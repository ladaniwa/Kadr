package app.ladaniwa.kadr

import android.content.Context
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi

/**
 * One application-looper decoder/owner, never persisted. Nothing here can
 * replace media, seek, play, pause, open a document, or start a network request.
 * The host renders actual CueGroups in its SubtitleView, below its controls.
 */
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
internal class KadrTrackSelector(private val owner:Long, private val localQuality:Boolean=false,
    private val onlineHls:Boolean=false) {
    private sealed interface Action {
        data class Pick(val type:Int,val group:Int,val index:Int):Action
        data object TextOff:Action
        data object VideoAuto:Action
    }
    private val tickets=TrackTickets<Action>()
    private var lastRussian:Boolean?=null
    private var lastParameters:TrackSelectionParameters?=null
    private var lastSnapshot=PlayerTrackSnapshot()

    private var probe:LocalTrackTitleProbe?=null
    private var namedUri:Uri?=null
    private var localCatalog=Mp4TrackCatalog.EMPTY

    /** Main-looper call exactly once on a new local playback session; no SAF URI crosses the bridge. */
    fun loadLocalNames(context:Context,uri:Uri,changed:()->Unit) {
        if(!localQuality || uri.scheme!="content") return
        close()
        namedUri=uri
        val job=LocalTrackTitleProbe { found ->
            if(namedUri==uri && found!==Mp4TrackCatalog.EMPTY) {
                localCatalog=found; lastRussian=null
                changed()
            }
        }
        probe=job; job.start(context,uri)
    }
    fun close() {
        probe?.close(); probe=null; namedUri=null; localCatalog=Mp4TrackCatalog.EMPTY
        lastRussian=null
    }
    private fun catalog(player:Player):Mp4TrackCatalog =
        if(namedUri!=null && player.isCommandAvailable(Player.COMMAND_GET_CURRENT_MEDIA_ITEM) &&
            namedUri==player.currentMediaItem?.localConfiguration?.uri) localCatalog else Mp4TrackCatalog.EMPTY

    private fun tracks(player:Player)=if(player.isCommandAvailable(Player.COMMAND_GET_TRACKS))
        player.currentTracks else Tracks.EMPTY
    private fun canSet(player:Player)=player.isCommandAvailable(Player.COMMAND_SET_TRACK_SELECTION_PARAMETERS) &&
        player.isCommandAvailable(Player.COMMAND_GET_CURRENT_MEDIA_ITEM) && player.currentMediaItem!=null

    private fun scope(player:Player,tracks:Tracks):TrackEpoch {
        val item=if(player.isCommandAvailable(Player.COMMAND_GET_CURRENT_MEDIA_ITEM)) player.currentMediaItem else null
        val commands=(if(canSet(player)) 1 else 0) or
            (if(player.isCommandAvailable(Player.COMMAND_GET_TEXT)) 2 else 0)
        return TrackEpoch(owner,player,item,tracks,commands,catalog(player))
    }

    fun snapshot(player:Player,russian:Boolean):PlayerTrackSnapshot {
        val tracks=tracks(player)
        val moved=tickets.bind(scope(player,tracks))
        val parameters=player.trackSelectionParameters
        if(!moved && lastRussian==russian && lastParameters===parameters) return lastSnapshot
        lastRussian=russian; lastParameters=parameters
        if(!canSet(player) || tracks.isEmpty) {
            lastSnapshot=PlayerTrackSnapshot()
            return lastSnapshot
        }
        // Overrides key on TrackGroup *equality*. Do not offer two indistinguishable
        // groups that Media3 itself could not address independently.
        val counts=tracks.groups.groupingBy { it.mediaTrackGroup }.eachCount()
        val audio=mutableListOf<TrackDescription>()
        val text=mutableListOf<TrackDescription>()
        val textDisabled=C.TRACK_TYPE_TEXT in parameters.disabledTrackTypes
        val canRenderText=player.isCommandAvailable(Player.COMMAND_GET_TEXT)
        val selectedCounts=mutableMapOf<Int,Int>()
        for(g in tracks.groups) {
            if(g.type==C.TRACK_TYPE_AUDIO || g.type==C.TRACK_TYPE_TEXT)
                selectedCounts[g.type]=(selectedCounts[g.type] ?: 0)+(0 until g.length).count(g::isTrackSelected)
        }
        val local=catalog(player)
        // Only join by *unique* Media3 Format.id, including unsupported tracks. TrackGroup.id is not tkhd.id.
        val occurrences=mutableMapOf<String,Int>()
        if(local!==Mp4TrackCatalog.EMPTY) for(group in tracks.groups) for(index in 0 until group.length) {
            group.getTrackFormat(index).id?.let { occurrences[it]=(occurrences[it] ?: 0)+1 }
        }
        tracks.groups.forEachIndexed { g, group ->
            val isText=group.type==C.TRACK_TYPE_TEXT
            if((group.type!=C.TRACK_TYPE_AUDIO && !isText) || (isText && !canRenderText) ||
                counts[group.mediaTrackGroup]!=1) return@forEachIndexed
            val dest=if(isText) text else audio
            for(index in 0 until group.length) {
                if(!group.isTrackSupported(index)) continue
                val format=group.getTrackFormat(index)
                val matches=occurrences[format.id] ?: 0
                if(isText && local.isChapter(format.id,matches)) continue
                val name=if(isText) null else safeTrackLabel(local.audioTitle(format.id,matches))
                val id=tickets.token(Action.Pick(group.type,g,index))
                // Adaptive selected sets do not identify a single playing rendition.
                val selected=group.isTrackSelected(index) && (!isText || !textDisabled) &&
                    (selectedCounts[group.type]==1 || parameters.overrides[group.mediaTrackGroup]?.trackIndices?.singleOrNull()==index)
                dest+=TrackDescription(id,name ?: displayLabel(format,russian),format.language,roles(format,isText),
                    format.channelCount,selected)
            }
        }
        val audioRows=describeTracks(audio,russian,false)
        val subtitleRows=if(text.isEmpty()) emptyList() else listOf(
            PlayerTrackChoice(tickets.token(Action.TextOff),if(russian) "Выключены" else "Off",null,
                textDisabled || !tracks.isTypeSelected(C.TRACK_TYPE_TEXT))
        )+describeTracks(text,russian,true)
        lastSnapshot=PlayerTrackSnapshot(audioRows,subtitleRows,quality(tracks,parameters,russian))
        return lastSnapshot
    }

    private fun quality(tracks:Tracks,parameters:TrackSelectionParameters,ru:Boolean):List<PlayerTrackChoice> {
        if(!localQuality && !onlineHls) return emptyList()
        val groupIndex=tracks.groups.indices.filter { tracks.groups[it].type==C.TRACK_TYPE_VIDEO }.singleOrNull()
            ?: return emptyList()
        val group=tracks.groups[groupIndex]
        val indices=(0 until group.length).filter { group.isTrackSupported(it) }
        val formats=indices.map(group::getTrackFormat)
        if(!videoLadder(localQuality || onlineHls,group.isAdaptiveSupported,formats.map { it.width to it.height })) return emptyList()
        val first=formats.first()
        // Multiple camera angles, rotations, aspect ratios or auxiliary pictures are not "quality".
        if(formats.any { f -> f.roleFlags and C.ROLE_FLAG_MAIN.inv()!=0 || f.roleFlags!=first.roleFlags ||
                f.rotationDegrees!=first.rotationDegrees || f.pixelWidthHeightRatio!=first.pixelWidthHeightRatio ||
                f.language!=first.language || f.labels!=first.labels }) return emptyList()
        val override=parameters.overrides[group.mediaTrackGroup]
        return listOf(PlayerTrackChoice(tickets.token(Action.VideoAuto),if(ru) "Авто" else "Auto",null,override==null))+
            indices.sortedByDescending { group.getTrackFormat(it).height }.map { i ->
                val f=group.getTrackFormat(i)
                PlayerTrackChoice(tickets.token(Action.Pick(C.TRACK_TYPE_VIDEO,groupIndex,i)),"${f.width} × ${f.height}",
                    null,override?.trackIndices?.singleOrNull()==i)
            }
    }

    fun select(player:Player,id:String):Boolean {
        val tracks=tracks(player)
        val action=tickets.resolve(scope(player,tracks),id) ?: return false
        if(!canSet(player)) return false
        val current=player.trackSelectionParameters
        val builder=current.buildUpon()
        when(action) {
            Action.TextOff -> builder.clearOverridesOfType(C.TRACK_TYPE_TEXT).setTrackTypeDisabled(C.TRACK_TYPE_TEXT,true)
            Action.VideoAuto -> builder.clearOverridesOfType(C.TRACK_TYPE_VIDEO).setTrackTypeDisabled(C.TRACK_TYPE_VIDEO,false)
            is Action.Pick -> {
                val group=tracks.groups.getOrNull(action.group) ?: return false
                if(group.type!=action.type || action.index !in 0 until group.length ||
                    !group.isTrackSupported(action.index)) return false
                builder.setTrackTypeDisabled(action.type,false)
                    .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup,action.index))
            }
        }
        val next=builder.build()
        if(next!=current) player.trackSelectionParameters=next
        return true
    }

    private fun displayLabel(format:Format,ru:Boolean):String? {
        val language=if(ru) "ru" else "en"
        return format.labels.firstNotNullOfOrNull { label ->
            if(label.language?.substringBefore('-').equals(language,true)) safeTrackLabel(label.value) else null
        } ?: safeTrackLabel(format.label) ?: format.labels.firstNotNullOfOrNull { safeTrackLabel(it.value) }
    }

    private fun roles(f:Format,text:Boolean)=buildList {
        fun has(role:Int)=f.roleFlags and role!=0
        if(has(C.ROLE_FLAG_MAIN)) add(TrackRole.MAIN)
        if(has(C.ROLE_FLAG_ALTERNATE)) add(TrackRole.ALTERNATE)
        if(has(C.ROLE_FLAG_DUB)) add(if(text) TrackRole.TRANSLATED else TrackRole.DUB)
        if(has(C.ROLE_FLAG_COMMENTARY)) add(TrackRole.COMMENTARY)
        if(has(C.ROLE_FLAG_DESCRIBES_VIDEO)) add(TrackRole.DESCRIPTION)
        if(has(C.ROLE_FLAG_CAPTION)) add(TrackRole.CAPTIONS)
        if(has(C.ROLE_FLAG_DESCRIBES_MUSIC_AND_SOUND)) add(TrackRole.SOUNDS)
        if(text && f.selectionFlags and C.SELECTION_FLAG_FORCED!=0) add(TrackRole.FORCED)
    }
}

internal fun PlayerSpeed.set(player:Player,speed:Float):Boolean {
    if(!accepts(speed) || !player.isCommandAvailable(Player.COMMAND_SET_SPEED_AND_PITCH)) return false
    if(player.playbackParameters.speed!=speed) player.setPlaybackSpeed(speed)
    return true
}
