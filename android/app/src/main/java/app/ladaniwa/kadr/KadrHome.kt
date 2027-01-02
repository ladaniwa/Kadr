package app.ladaniwa.kadr

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.toArgb
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.ladaniwa.kadr.design.KadrTheme

internal enum class HomeSection(val tag:String, val russian:String, val english:String) {
    Sources("nav_sources","Источники","Sources"),
    Library("nav_library","Медиатека","Library"),
    Traffic("nav_traffic","Трафик","Data usage"),
    Settings("nav_settings","Настройки","Settings")
}

// Immutable display values only. No document, owner token, player or ticking position.
internal data class HomeUi(
    val ru:Boolean=false,
    val language:LanguagePreference=LanguagePreference.SYSTEM,
    val canPlayDemo:Boolean=false,
    val canPick:Boolean=false,
    val validating:Boolean=false,
    val notice:String?=null,
    val failure:String?=null,
    val catalog:Catalog=Catalog(),
    val theme:ThemePreference=ThemePreference.SYSTEM
)

@Composable
internal fun KadrHome(
    ui:HomeUi, section:HomeSection, navigate:(HomeSection)->Unit,
    play:()->Unit, pick:()->Unit,
    playFile:(String)->Unit, favorite:(String,Boolean)->Unit, rename:(String,String)->Unit,
    remove:(String)->Unit, language:(LanguagePreference)->Unit, restart:()->Unit,
    onOpenBrowser:(String?)->Unit, onlineStats:RemotePlaybackStats?=null,
    onTheme:(ThemePreference)->Unit={}, background:(Int)->Unit
) {
    KadrTheme(darkTheme=ui.theme.isDark(isSystemInDarkTheme())) {
        val scheme=MaterialTheme.colorScheme
        SideEffect { background(scheme.surface.toArgb()) }
        val pages=rememberSaveableStateHolder()
        Surface(Modifier.fillMaxSize().semantics { testTagsAsResourceId=true }) {
            // Compose is the single insets owner. The controls remain inside safeDrawing; the
            // phone navigation surface extends BELOW them with exactly the same container color.
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val safe=WindowInsets.safeDrawing
                val density=LocalDensity.current
                val direction=LocalLayoutDirection.current
                val horizontal=with(density) { (safe.getLeft(this,direction)+safe.getRight(this,direction)).toDp() }
                val rail=maxWidth-horizontal>=600.dp
                val navColor=scheme.surfaceContainer
                if(!rail) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                    .windowInsetsBottomHeight(safe).background(navColor))
                val insets=WindowInsets(0,0,0,0)
                Row(Modifier.fillMaxSize().windowInsetsPadding(safe).testTag("home_safe_bounds")) {
                    if(rail) {
                        NavigationRail(
                            modifier=Modifier.testTag("nav_rail").fillMaxHeight()
                                .verticalScroll(rememberScrollState()),
                            windowInsets=insets
                        ) {
                            HomeSection.entries.forEach { tab ->
                                NavigationRailItem(
                                    selected=section==tab, onClick={ navigate(tab) },
                                    icon={ SectionIcon(tab) }, label={ SectionLabel(tab,ui.ru) },
                                    modifier=Modifier.testTag(tab.tag).width(104.dp)
                                )
                            }
                        }
                    }
                    Column(Modifier.weight(1f).fillMaxHeight()) {
                        Box(Modifier.weight(1f).fillMaxWidth()) {
                            Column(Modifier.fillMaxSize()) {
                                if(ui.failure!=null && section!=HomeSection.Settings) {
                                    FailurePage(ui.failure,ui.ru,restart)
                                } else {
                                    if(ui.notice!=null && (section==HomeSection.Library || section==HomeSection.Sources)) {
                                        Text(ui.notice,Modifier.fillMaxWidth().testTag("document_notice")
                                            .semantics { liveRegion=LiveRegionMode.Polite }
                                            .padding(horizontal=20.dp,vertical=8.dp),
                                            style=MaterialTheme.typography.bodyMedium,
                                            color=if(ui.validating || ui.catalog.duplicate!=null) MaterialTheme.colorScheme.primary
                                                else MaterialTheme.colorScheme.error)
                                    }
                                    pages.SaveableStateProvider(section.name) {
                                        when(section) {
                                            HomeSection.Library -> KadrLibraryScreen(ui.ru,ui.canPlayDemo,
                                                ui.canPick,ui.validating,play,pick,
                                                rows=ui.catalog.rows,onPlayFile=playFile,onFavorite=favorite,
                                                onRename=rename,onRemove=remove,catalogDamaged=ui.catalog.damaged,
                                                catalogLoading=ui.catalog.loading,canPlayFiles=ui.canPick && !ui.validating)
                                            HomeSection.Sources -> KadrSourcesScreen(ui.ru,ui.canPick,ui.validating,ui.canPlayDemo,pick,onOpenBrowser)
                                            HomeSection.Traffic -> KadrTrafficScreen(ui.ru,onlineStats)
                                            HomeSection.Settings -> KadrSettingsScreen(ui.ru,ui.language,language,theme=ui.theme,onTheme=onTheme)
                                        }
                                    }
                                }
                            }
                        }
                        if(!rail) {
                            NavigationBar(Modifier.testTag("nav_bar"),containerColor=navColor,tonalElevation=0.dp,windowInsets=insets) {
                                HomeSection.entries.forEach { tab ->
                                    NavigationBarItem(
                                        selected=section==tab, onClick={ navigate(tab) },
                                        icon={ SectionIcon(tab) }, label={ SectionLabel(tab,ui.ru) },
                                        modifier=Modifier.testTag(tab.tag)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FailurePage(message:String,ru:Boolean,restart:()->Unit) {
    Column(
        modifier=Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment=Alignment.CenterHorizontally,
        verticalArrangement=Arrangement.spacedBy(16.dp,Alignment.CenterVertically)
    ) {
        Text(message,Modifier.testTag("panel_failure").semantics { liveRegion=LiveRegionMode.Polite },
            style=MaterialTheme.typography.titleMedium,textAlign=TextAlign.Center)
        Button(onClick=restart,modifier=Modifier.testTag("restart_panel")) {
            Text(if(ru) "Перезапустить" else "Restart")
        }
    }
}

@Composable
private fun SectionLabel(tab:HomeSection,ru:Boolean) {
    Text(if(ru) tab.russian else tab.english,textAlign=TextAlign.Center)
}

// NavigationRailItem and NavigationBarItem merge the text label into their
// selectable semantics. The decorative marks should not be announced twice.
@Composable
private fun SectionIcon(tab:HomeSection) {
    val ink=LocalContentColor.current
    Canvas(Modifier.size(24.dp)) {
        scale(size.width/24f,pivot=Offset.Zero) {
            val stroke=Stroke(width=1.8f,cap=StrokeCap.Round)
            fun line(x:Float,y:Float,x2:Float,y2:Float) =
                drawLine(ink,Offset(x,y),Offset(x2,y2),1.8f,StrokeCap.Round)
            when(tab) {
                HomeSection.Library -> {
                    line(6f,3f,18f,3f)
                    drawRoundRect(ink,Offset(2f,6.5f),Size(20f,14f),CornerRadius(3f),style=stroke)
                    drawPath(Path().apply {
                        moveTo(10f,10f); lineTo(15.5f,13.5f); lineTo(10f,17f); close()
                    },ink)
                }
                HomeSection.Sources -> {
                    drawCircle(ink,9.5f,Offset(12f,12f),style=stroke)
                    drawOval(ink,Offset(8f,2.5f),Size(8f,19f),style=stroke)
                    line(3f,12f,21f,12f)
                }
                HomeSection.Traffic -> {
                    line(3f,20f,21f,20f)
                    line(5f,15f,5f,11f)
                    line(12f,15f,12f,4f)
                    line(19f,15f,19f,8f)
                }
                HomeSection.Settings -> {
                    for((y,x) in listOf(5f to 8f,12f to 16f,19f to 10f)) {
                        line(3f,y,x-2.5f,y)
                        drawCircle(ink,2.5f,Offset(x,y),style=stroke)
                        line(x+2.5f,y,21f,y)
                    }
                }
            }
        }
    }
}
