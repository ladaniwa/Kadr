package app.ladaniwa.kadr;

import android.content.Context;
import android.net.Uri;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.TransferListener;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.drm.DrmSessionManager;
import androidx.media3.exoplayer.hls.HlsDataSourceFactory;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.hls.playlist.*;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo;
import androidx.media3.exoplayer.upstream.ParsingLoadable;
import java.io.ByteArrayInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
import okhttp3.Call;
import okhttp3.OkHttpClient;

@UnstableApi
final class KadrRemoteSession implements Closeable {
    private final KadrRemoteOrigins origins;
    private final KadrRemoteUrls.Source source;
    private final KadrRemoteTransport transport;
    private final AtomicLong bytes=new AtomicLong();

    KadrRemoteSession(Context context,String page,String media,BooleanSupplier meteredAllowed){
        this(context,page,media,Collections.singleton(KadrRemoteUrls.origin(page)),meteredAllowed);
    }

    /** Only the native confirmation owner supplies canonical page/media origin consent. */
    KadrRemoteSession(Context context,String page,String media,Set<String> approvedOrigins,BooleanSupplier meteredAllowed){
        this(context,page,media,approvedOrigins,()->true,meteredAllowed);
    }

    KadrRemoteSession(Context context,String page,String media,Set<String> approvedOrigins,
                      BooleanSupplier leaseActive,BooleanSupplier meteredAllowed){
        this(context,page,media,null,approvedOrigins,leaseActive,meteredAllowed);
    }

    KadrRemoteSession(Context context,String page,String media,String hint,Set<String> approvedOrigins,
                      BooleanSupplier leaseActive,BooleanSupplier meteredAllowed){
        this.source=KadrRemoteUrls.source(media,hint);
        this.origins=KadrRemoteOrigins.approved(page,source,approvedOrigins);
        this.transport=new KadrRemoteTransport(context,origins,leaseActive,meteredAllowed);
    }

    /** Readable media/manifest bytes passed to Media3; not radio, website, or device-wide traffic. */
    public long getBytesRead(){return bytes.get();}
    @Override public void close(){transport.close();}

    static DefaultLoadControl loadControl(){
        return new DefaultLoadControl.Builder().setBufferDurationsMs(12_000,30_000,2_000,3_500)
                .setTargetBufferBytes(12*1024*1024).setPrioritizeTimeOverSizeThresholds(false).build();
    }

    public MediaSource mediaSource(){
        boolean hls=KadrRemoteUrls.HLS.equals(source.mime);
        MediaItem item=new MediaItem.Builder().setUri(source.uri.toString())
                .setMimeType(hls?MimeTypes.APPLICATION_M3U8:MimeTypes.VIDEO_MP4).build();
        DefaultLoadErrorHandlingPolicy retry=new DefaultLoadErrorHandlingPolicy(2){
            @Override public long getRetryDelayMsFor(LoadErrorInfo info){
                if(!KadrRemoteFailure.mayRetry(info.exception,info.errorCount))return C.TIME_UNSET;
                long normal=super.getRetryDelayMsFor(info);
                return normal==C.TIME_UNSET?normal:Math.max(500,normal);
            }
        };
        if(hls){
            HlsDataSourceFactory factories=Scoped::new;
            return new HlsMediaSource.Factory(factories).setPlaylistParserFactory(new ClearPlaylists())
                    .setDrmSessionManagerProvider(unused->DrmSessionManager.DRM_UNSUPPORTED)
                    .setLoadErrorHandlingPolicy(retry).createMediaSource(item);
        }
        androidx.media3.extractor.ExtractorsFactory mp4=()->new androidx.media3.extractor.Extractor[]{
            new androidx.media3.extractor.mp4.FragmentedMp4Extractor(),new androidx.media3.extractor.mp4.Mp4Extractor()
        };
        return new ProgressiveMediaSource.Factory(()->new Scoped(C.DATA_TYPE_MEDIA),mp4)
                .setContinueLoadingCheckIntervalBytes(128*1024)
                .setDrmSessionManagerProvider(unused->DrmSessionManager.DRM_UNSUPPORTED)
                .setLoadErrorHandlingPolicy(retry).createMediaSource(item);
    }

    private final class Scoped implements DataSource {
        private final ArrayList<TransferListener> listeners=new ArrayList<>();
        private final int type;
        private DataSource delegate;
        private KadrRemoteTransport.Route route;
        private Call call;
        Scoped(int type){this.type=type;}
        @Override public void addTransferListener(TransferListener t){
            if(!listeners.contains(t)){listeners.add(t);if(delegate!=null)delegate.addTransferListener(t);}
        }
        @Override public long open(DataSpec spec)throws IOException {
            if(type==C.DATA_TYPE_DRM)throw new KadrRemoteFailure("protected_media");
            // Media3 resolves all HLS child resources before the DataSource sees them.
            // An unapproved child never reaches DNS, whether a variant, segment or rendition.
            origins.requireResource(spec.uri.toString());
            if(spec.httpMethod!=DataSpec.HTTP_METHOD_GET || spec.httpBody!=null)throw new KadrRemoteFailure("source");
            try{
                route=transport.route();
                OkHttpClient client=transport.client(route);
                delegate=new OkHttpDataSource.Factory(request->{
                    Call next=transport.newCall(client,request);
                    call=next;
                    return next;
                }).createDataSource();
                for(TransferListener t:listeners)delegate.addTransferListener(t);
                // Keep only Media3's position/length. No arbitrary request headers or compression.
                DataSpec clean=spec.buildUpon().setHttpRequestHeaders(Collections.emptyMap()).setFlags(0).build();
                return delegate.open(clean);
            }catch(IOException e){
                if(call!=null)call.cancel();
                IOException failure=transportError(e);
                try{close();}catch(IOException ignored){}
                throw failure;
            }
        }
        @Override public int read(byte[] b,int offset,int length)throws IOException{
            if(delegate==null)throw new KadrRemoteFailure("closed");
            try{
                transport.checkRead(route);
                int n=delegate.read(b,offset,length);
                transport.checkRead(route);
                if(n>0)bytes.addAndGet(n);
                return n;
            }catch(IOException e){
                if(call!=null)call.cancel();
                throw transportError(e);
            }
        }
        private IOException transportError(IOException e) {
            // A revoked lease or lost route can cancel a blocked socket read. Preserve that
            // policy result rather than reporting a misleading generic network failure.
            if(route!=null)try{transport.checkRead(route);}catch(IOException changed){return KadrRemoteFailure.clean(changed);}
            return KadrRemoteFailure.clean(e);
        }
        @Override public Uri getUri(){return delegate==null?null:delegate.getUri();}
        @Override public void close()throws IOException{
            try{if(delegate!=null)delegate.close();}
            catch(IOException ex){throw KadrRemoteFailure.clean(ex);}
            finally{
                if(call!=null)transport.forget(call);
                call=null;route=null;delegate=null;
            }
        }
    }

    private static final class ClearPlaylists implements HlsPlaylistParserFactory {
        private final HlsPlaylistParserFactory standard=new DefaultHlsPlaylistParserFactory();
        private static ParsingLoadable.Parser<HlsPlaylist> guarded(ParsingLoadable.Parser<HlsPlaylist> parser){
            return (uri,in)->{
                byte[] data=KadrRemoteBoundary.readBounded(in,512*1024,()->{});
                return KadrRemoteBoundary.decoded(data,bytes->parser.parse(uri,new ByteArrayInputStream(bytes)));
            };
        }
        @Override public ParsingLoadable.Parser<HlsPlaylist> createPlaylistParser(){return guarded(standard.createPlaylistParser());}
        @Override public ParsingLoadable.Parser<HlsPlaylist> createPlaylistParser(HlsMultivariantPlaylist master,HlsMediaPlaylist previous){
            return guarded(standard.createPlaylistParser(master,previous));
        }
    }
}
