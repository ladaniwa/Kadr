package app.ladaniwa.kadr;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.SystemClock;
import java.io.Closeable;
import java.io.IOException;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
import okhttp3.Authenticator;
import okhttp3.Call;
import okhttp3.Request;
import okhttp3.CookieJar;
import okhttp3.OkHttpClient;

/** Session-private connection pool. DNS and sockets stay on the exact same active Android Network. */
final class KadrRemoteTransport implements Closeable {
    private final String origin,host;
    private final BooleanSupplier meteredAllowed;
    private final ConnectivityManager cm;
    private final AtomicLong generation=new AtomicLong();
    private final KadrRemoteCalls calls=new KadrRemoteCalls();
    private final ConnectivityManager.NetworkCallback callback=new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network n){generation.incrementAndGet();changedPath(n);}
        @Override public void onLost(Network n){generation.incrementAndGet();revokedPath(n);}
        @Override public void onCapabilitiesChanged(Network n,NetworkCapabilities c){
            generation.incrementAndGet();
            boolean costly=KadrRemoteNetworkPolicy.costly(c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR),
                c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),false);
            if(!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) || costly && !meteredAllowed.getAsBoolean())revokedPath(n);
        }
    };
    private Network owner;
    private OkHttpClient pool;
    private boolean observed;
    private volatile boolean closed;

    KadrRemoteTransport(Context context,String origin,BooleanSupplier meteredAllowed) {
        this.origin=origin;
        this.host=KadrRemoteUrls.page(origin).getHost();
        this.meteredAllowed=meteredAllowed;
        this.cm=context.getApplicationContext().getSystemService(ConnectivityManager.class);
        // If instrumentation/OEM cannot install a callback, read checks fall back to live queries.
        if(cm!=null)try{cm.registerDefaultNetworkCallback(callback);observed=true;}catch(RuntimeException ignored){}
    }

    private void live()throws IOException {if(closed)throw new KadrRemoteFailure("closed");}
    Route route() throws IOException {
        live();
        if(cm==null)throw new KadrRemoteFailure("offline");
        try{
            Network n=cm.getActiveNetwork();
            NetworkCapabilities caps=n==null?null:cm.getNetworkCapabilities(n);
            if(caps==null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
                throw new KadrRemoteFailure("offline");
            boolean metered=KadrRemoteNetworkPolicy.costly(caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR),
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),cm.isActiveNetworkMetered());
            if(metered && !meteredAllowed.getAsBoolean())throw new KadrRemoteFailure("metered");
            if(!n.equals(cm.getActiveNetwork()))throw new IOException("path_changed");
            return new Route(n,metered);
        }catch(SecurityException e){throw new KadrRemoteFailure("network_permission");}
    }
    static final class Route {
        final Network network; boolean metered; long seen=-1,last;
        Route(Network network,boolean metered){this.network=network;this.metered=metered;}
    }

    void checkRead(Route bound)throws IOException {
        live();
        // Sockets cannot drift from the selected interface. Policy revocation is observed on every read.
        if(bound.metered && !meteredAllowed.getAsBoolean())throw new KadrRemoteFailure("metered");
        long v=generation.get(),now=SystemClock.elapsedRealtime();
        if(!observed || bound.seen!=v || now-bound.last>=250){
            Route fresh=route();
            if(!bound.network.equals(fresh.network))throw new IOException("path_changed");
            bound.metered=fresh.metered;bound.seen=v;bound.last=now;
        }
    }
    private void checkRoute(Network n)throws IOException {
        if(!route().network.equals(n))throw new IOException("path_changed");
    }

    synchronized OkHttpClient client(Route bound)throws IOException {
        checkRoute(bound.network);
        if(pool!=null && bound.network.equals(owner))return pool;
        clearPool();
        Network n=bound.network;
        pool=new OkHttpClient.Builder().socketFactory(n.getSocketFactory()).proxy(Proxy.NO_PROXY)
          .dns(name->{
              try{
                  checkRoute(n);
                  if(!host.equalsIgnoreCase(name))throw new KadrRemoteFailure("source");
                  List<InetAddress> resolved=Arrays.asList(n.getAllByName(name));
                  if(!KadrRemoteUrls.publicAnswers(resolved))throw new KadrRemoteFailure("dns_policy");
                  if(android.os.Build.VERSION.SDK_INT>=30){
                      android.net.LinkProperties props=cm.getLinkProperties(n);
                      if(props==null)throw new IOException("path_changed");
                      android.net.IpPrefix translator=props.getNat64Prefix();
                      if(translator!=null && !(translator.getPrefixLength()==96 && KadrRemoteUrls.standardNat64(translator.getRawAddress())))
                          for(InetAddress ip:resolved)if(translator.contains(ip))throw new KadrRemoteFailure("dns_policy");
                  }
                  return resolved;
              }catch(SecurityException revoked){
                  UnknownHostException masked=new UnknownHostException("dns");
                  masked.initCause(new KadrRemoteFailure("network_permission"));
                  throw masked;
              }catch(IOException e){
                  UnknownHostException masked=new UnknownHostException("dns");
                  KadrRemoteFailure known=KadrRemoteFailure.terminal(e);
                  if(known!=null)masked.initCause(known);
                  throw masked;
              }
          })
          .cookieJar(CookieJar.NO_COOKIES).authenticator(Authenticator.NONE).proxyAuthenticator(Authenticator.NONE)
          .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
          .connectTimeout(10,TimeUnit.SECONDS).readTimeout(15,TimeUnit.SECONDS)
          .addInterceptor(new KadrRemoteBoundary(origin,()->checkRoute(n)))
          .addNetworkInterceptor(chain->{checkRoute(n);return chain.proceed(chain.request());}).build();
        owner=n;
        return pool;
    }
    synchronized Call newCall(OkHttpClient expected, Request request){
        Call call=expected.newCall(request);
        if(closed || pool!=expected){call.cancel();return call;}
        return calls.track(call);
    }
    void forget(Call call){calls.forget(call);}
    private synchronized void changedPath(Network n){if(owner!=null&&!owner.equals(n))clearPool();}
    private synchronized void revokedPath(Network n){if(n.equals(owner))clearPool();}
    private void clearPool(){
        calls.cancelAll();
        if(pool!=null){pool.dispatcher().cancelAll();pool.connectionPool().evictAll();pool=null;}
        owner=null;
    }
    @Override public synchronized void close(){
        if(closed)return;
        closed=true;
        calls.close();
        if(observed)try{cm.unregisterNetworkCallback(callback);}catch(RuntimeException ignored){}
        clearPool();
    }
}
