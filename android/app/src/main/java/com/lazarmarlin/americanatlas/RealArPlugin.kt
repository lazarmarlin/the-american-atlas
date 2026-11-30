package com.lazarmarlin.americanatlas

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix as BitmapMatrix
import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import android.opengl.Matrix
import android.os.Handler
import android.os.HandlerThread
import android.util.Base64
import android.view.PixelCopy
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARSceneView
import io.github.sceneview.ar.node.AnchorNode
import io.github.sceneview.math.Position
import io.github.sceneview.math.Rotation
import dev.romainguy.kotlin.math.Quaternion
import io.github.sceneview.math.Scale
import io.github.sceneview.math.Transform
import io.github.sceneview.math.Size
import io.github.sceneview.node.ImageNode
import java.io.ByteArrayOutputStream
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.hypot

/**
 * Real AR for the cryptid camera (Android phones with Google Play Services for AR).
 *
 * ARCore finds the ground; the creature's picture stands on it as a flat cutout that always turns to
 * face you, so you can walk up to it and around it. The camera picture is drawn behind the web page
 * (made see-through while this runs), so the page keeps the buttons, grain and notes on top.
 *
 * The page asks for the camera first (the Mic plugin). Phones without ARCore keep the tilt camera:
 * [available] says which.
 */
@CapacitorPlugin(name = "RealAr")
class RealArPlugin : Plugin() {
    private var sceneView: ARSceneView? = null
    private var anchor: AnchorNode? = null
    private var cutout: ImageNode? = null
    private var art: Bitmap? = null
    private var tallM = 2.0f
    private var upM = 0f
    private var floorFound = false
    private var lastView = 0L
    private var lastReport: Pair<Boolean, Int>? = null
    private var restoreColor = Color.BLACK

    // Where it's going (in the anchor's own frame, meters) and how fast, and how far "up" it is
    // (1 standing, 0 ducked out of sight).
    private var atX = 0f
    private var atZ = 0f
    private var fromX = 0f
    private var fromZ = 0f
    private var toX = 0f
    private var toZ = 0f
    private var moveStart = 0L
    private var moveMs = 0L
    private var shown = 1f
    private var shownTo = 1f
    private var shownPerMs = 0f
    private var stepPhase = 0f
    private var lastTick = 0L

    // The test app's readout: what the phone thinks is going on.
    private var debug = false
    private var lastDebug = 0L
    private var lastError: String? = null

    // The trail of tracks leading to it (lying on the ground), each popping in at its time.
    private var trackAnchor: AnchorNode? = null
    /** Each print: its node, when it pops in, and where it lies (relative to the trail's anchor). */
    private data class Print(val node: ImageNode, val at: Long, val pos: Position, val turn: Quaternion)
    private val prints = mutableListOf<Print>()

    // The trail-cam blur: the camera view copied small a few times a second and stretched back
    // over it (the page can't see the camera picture to blur it itself).
    private var fuzzView: ImageView? = null
    private var fuzzWide = 110
    private var fuzzThread: HandlerThread? = null
    private var fuzzBufs = arrayOfNulls<Bitmap>(2)
    private var fuzzTurn = 0
    @Volatile private var fuzzOn = false

    /** Does this phone do ARCore? (`installed`: ready now; else it can be added from the Play Store.) */
    @PluginMethod
    fun available(call: PluginCall) {
        val apk = ArCoreApk.getInstance()
        val tries = intArrayOf(0)
        val handler = Handler(context.mainLooper)
        fun check() {
            val a = apk.checkAvailability(context)
            if (a.isTransient && tries[0]++ < 20) {
                handler.postDelayed({ check() }, 150)
                return
            }
            call.resolve(
                JSObject()
                    .put("supported", a.isSupported)
                    .put("installed", a == ArCoreApk.Availability.SUPPORTED_INSTALLED)
            )
        }
        check()
    }

    /** Start the AR camera behind the page, with the creature's picture ready to stand somewhere. */
    @PluginMethod
    fun start(call: PluginCall) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            call.reject("camera")
            return
        }
        val image = call.getString("image")
        if (image == null) {
            call.reject("No picture")
            return
        }
        val bitmap = runCatching {
            val bytes = Base64.decode(image.substringAfter(","), Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
        if (bitmap == null) {
            call.reject("Couldn't read the picture")
            return
        }
        art = bitmap
        tallM = call.getFloat("tall") ?: 2.0f
        upM = call.getFloat("up") ?: 0f
        fuzzWide = (call.getInt("fuzz") ?: 110).coerceIn(0, 400)
        debug = call.getBoolean("debug") ?: false
        restoreColor = runCatching { Color.parseColor(call.getString("restoreColor") ?: "#000000") }.getOrDefault(Color.BLACK)
        floorFound = false
        lastReport = null

        activity.runOnUiThread {
            if (sceneView != null) {
                call.resolve()
                return@runOnUiThread
            }
            try {
                bridge.webView.setBackgroundColor(Color.TRANSPARENT)
                val view = ARSceneView(context, sharedActivity = activity, sharedLifecycle = activity.lifecycle).apply {
                    layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    configureSession { _, config ->
                        config.planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
                        config.lightEstimationMode = Config.LightEstimationMode.DISABLED
                        config.depthMode = Config.DepthMode.DISABLED
                        config.instantPlacementMode = Config.InstantPlacementMode.DISABLED
                    }
                    planeRenderer.isVisible = true
                    onSessionFailed = { e -> notifyListeners("failed", JSObject().put("message", e.message ?: e.javaClass.simpleName)) }
                    onTrackingFailureChanged = { reason -> notifyListeners("tracking", JSObject().put("reason", reason?.name ?: "")) }
                    onSessionUpdated = { session, frame ->
                        // The ground: any upward-facing plane being tracked (all of them, not just
                        // the ones this frame changed, or it would flicker off).
                        val found = session.getAllTrackables(Plane::class.java).any {
                            it.type == Plane.Type.HORIZONTAL_UPWARD_FACING && it.trackingState == TrackingState.TRACKING
                        }
                        if (found != floorFound) {
                            floorFound = found
                            notifyListeners("floor", JSObject().put("found", found))
                        }
                        try {
                            // (Named so it can't be mistaken for the view's own animate(): inside
                            // this block a bare animate() is View.animate(), which does nothing here.)
                            this@RealArPlugin.stepScene()
                        } catch (e: Throwable) {
                            lastError = "${e.javaClass.simpleName}: ${e.message}".take(160)
                        }
                        if (debug && System.currentTimeMillis() - lastDebug > 500) {
                            lastDebug = System.currentTimeMillis()
                            runCatching { notifyListeners("debug", debugInfo(this, session)) }.onFailure { lastError = "debug: ${it.message}" }
                        }
                        // Is it in the frame, and how far: a few times a second.
                        val now = System.currentTimeMillis()
                        if (anchor != null && now - lastView > 250) {
                            lastView = now
                            val seen = seenNow(this)
                            if (seen != null) {
                                val report = Pair(seen.getBoolean("inView"), Math.round(seen.getDouble("dist") * 2).toInt() * 1000 + Math.round(seen.getDouble("bearing") / 30).toInt() + (if (seen.optBoolean("spotInView")) 1_000_000 else 0))
                                if (report != lastReport) {
                                    lastReport = report
                                    notifyListeners("view", seen)
                                }
                            }
                        }
                    }
                }
                val root = bridge.webView.parent as ViewGroup
                root.addView(view, 0)
                sceneView = view
                if (fuzzWide > 0) {
                    val fuzz = ImageView(context).apply {
                        layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                        scaleType = ImageView.ScaleType.FIT_XY
                        visibility = android.view.View.INVISIBLE
                        // Smooth the stretch into a soft smear (Android 12+; older phones get the
                        // smear from the tiny picture alone).
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            val r = 2.5f * resources.displayMetrics.density
                            setRenderEffect(RenderEffect.createBlurEffect(r, r, Shader.TileMode.CLAMP))
                        }
                    }
                    root.addView(fuzz, 1)
                    fuzzView = fuzz
                    startFuzz(view)
                }
                call.resolve()
            } catch (e: Throwable) {
                bridge.webView.setBackgroundColor(restoreColor)
                call.reject("ARCore didn't start: ${e.message}")
            }
        }
    }

    /** Stand the creature on the ground where the middle of the screen points (again: moves it there). */
    @PluginMethod
    fun place(call: PluginCall) {
        val view = sceneView
        val bitmap = art
        if (view == null || bitmap == null) {
            call.reject("Not running")
            return
        }
        activity.runOnUiThread {
            val frame = view.frame
            if (frame == null || frame.camera.trackingState != TrackingState.TRACKING) {
                call.resolve(JSObject().put("placed", false))
                return@runOnUiThread
            }
            // Out on the ground ahead: 3 m or more if there's room, else as far as the ground goes
            // (at least 0.8 m, for a small room), scanning up the middle of the screen.
            val hits = listOf(0.62f, 0.55f, 0.5f, 0.45f, 0.4f, 0.35f).mapNotNull { fy ->
                frame.hitTest(view.width / 2f, view.height * fy).firstOrNull {
                    val t = it.trackable
                    t is Plane && t.type == Plane.Type.HORIZONTAL_UPWARD_FACING && t.isPoseInPolygon(it.hitPose)
                }
            }
            val hit = hits.firstOrNull { it.distance in 3f..12f } ?: hits.filter { it.distance >= 0.8f }.maxByOrNull { it.distance }
            if (hit == null) {
                call.resolve(JSObject().put("placed", false))
                return@runOnUiThread
            }
            try {
                anchor?.let {
                    view.removeChildNode(it)
                    it.destroy()
                }
                val wide = tallM * bitmap.width / bitmap.height.toFloat()
                val node = AnchorNode(view.engine, hit.createAnchor())
                val image = ImageNode(
                    materialLoader = view.materialLoader,
                    bitmap = bitmap,
                    size = Size(wide, tallM),
                    center = Position(0f, upM + tallM / 2f, 0f),
                )
                node.addChildNode(image)
                view.addChildNode(node)
                anchor = node
                cutout = image
                lastReport = null
                atX = 0f; atZ = 0f; toX = 0f; toZ = 0f; moveMs = 0L
                shown = 1f; shownTo = 1f
                view.planeRenderer.isVisible = false
                call.resolve(JSObject().put("placed", true).put("dist", hit.distance.toDouble()))
            } catch (e: Throwable) {
                call.reject("Couldn't place it: ${e.message}")
            }
        }
    }

    /**
     * Lay a trail of tracks on the ground ahead, leading off from where the screen points, and stand
     * the creature (out of sight, ducked) where they end. The prints pop in one after another.
     *
     * `images`: the print pictures (PNG data URLs, top-down, toes up); `pattern`: steps (left/right,
     * left ones mirrored), line (end to end), scatter (any which way), spots; sizes in meters.
     */
    @PluginMethod
    fun tracks(call: PluginCall) {
        val view = sceneView
        val bitmap = art
        val arr = call.getArray("images")
        val pics = (0 until (arr?.length() ?: 0)).mapNotNull { i ->
            runCatching {
                val b64 = arr!!.getString(i).substringAfter(",")
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }.getOrNull()
        }
        if (view == null || bitmap == null || pics.isEmpty()) {
            call.reject("Not running")
            return
        }
        val pattern = call.getString("pattern") ?: "steps"
        val size = call.getFloat("size") ?: 0.35f
        val stride = (call.getFloat("stride") ?: 0.9f).coerceAtLeast(0.1f)
        val side = call.getFloat("side") ?: 0.1f
        val want = (call.getFloat("length") ?: 6f).coerceIn(2f, 12f)
        val bend = call.getFloat("bend") ?: 0f
        activity.runOnUiThread {
            val frame = view.frame
            val session = view.session
            if (frame == null || session == null || frame.camera.trackingState != TrackingState.TRACKING) {
                call.resolve(JSObject().put("placed", false))
                return@runOnUiThread
            }
            // Where it starts: the ground the screen points at, a step or two out.
            val start = listOf(0.62f, 0.55f, 0.5f, 0.68f).mapNotNull { fy ->
                frame.hitTest(view.width / 2f, view.height * fy).firstOrNull {
                    val t = it.trackable
                    t is Plane && t.type == Plane.Type.HORIZONTAL_UPWARD_FACING && t.isPoseInPolygon(it.hitPose) && it.distance > 0.8f
                }
            }.firstOrNull()
            if (start == null) {
                call.resolve(JSObject().put("placed", false))
                return@runOnUiThread
            }
            val ground = start.hitPose.ty()
            val planes = session.getAllTrackables(Plane::class.java).filter {
                it.type == Plane.Type.HORIZONTAL_UPWARD_FACING && it.trackingState == TrackingState.TRACKING && abs(it.centerPose.ty() - ground) < 0.35f
            }
            val onGround = { x: Float, z: Float -> planes.any { it.isPoseInPolygon(Pose.makeTranslation(x, ground, z)) } }
            val cp = frame.camera.pose
            var (dx, dz) = flat(cp.zAxis.let { floatArrayOf(-it[0], -it[1], -it[2]) })
            // Head off a little to one side, curving gently.
            val turn = Math.toRadians(bend.toDouble()).toFloat()
            var x = start.hitPose.tx()
            var z = start.hitPose.tz()
            val path = mutableListOf(Triple(x, z, Pair(dx, dz)))
            var walked = 0f
            while (walked + stride <= want) {
                val c = cos(turn * stride)
                val s2 = sin(turn * stride)
                val ndx = dx * c - dz * s2
                val ndz = dx * s2 + dz * c
                dx = ndx; dz = ndz
                val nx = x + dx * stride
                val nz = z + dz * stride
                if (!onGround(nx, nz)) break
                x = nx; z = nz
                walked += stride
                path += Triple(x, z, Pair(dx, dz))
            }
            if (path.size < 3) {
                call.resolve(JSObject().put("placed", false))
                return@runOnUiThread
            }
            try {
                clearTracks(view)
                anchor?.let { view.removeChildNode(it); it.destroy() }
                anchor = null
                cutout = null
                val holder = AnchorNode(view.engine, start.createAnchor())
                view.addChildNode(holder)
                trackAnchor = holder
                val mirrored = pics.map { b ->
                    Bitmap.createBitmap(b, 0, 0, b.width, b.height, BitmapMatrix().apply { preScale(-1f, 1f) }, true)
                }
                val rnd = java.util.Random()
                val now = System.currentTimeMillis()
                path.forEachIndexed { i, (px, pz, dir) ->
                    val (hx, hz) = dir
                    // Left or right of the line (steps), or anywhere near it (scatter, spots).
                    val lx = hz
                    val lz = -hx
                    val left = i % 2 == 0
                    val off = when (pattern) {
                        "steps" -> if (left) -side else side
                        "line" -> 0f
                        else -> (rnd.nextFloat() * 2 - 1) * side
                    }
                    var yawDeg = Math.toDegrees(atan2(-hx.toDouble(), -hz.toDouble())).toFloat()
                    when (pattern) {
                        "steps" -> yawDeg += if (left) -6f else 6f
                        "scatter" -> yawDeg += rnd.nextFloat() * 360f
                        "spots" -> yawDeg += rnd.nextFloat() * 360f
                    }
                    val pic = when (pattern) {
                        "steps" -> if (left) mirrored[0] else pics[0]
                        else -> pics[rnd.nextInt(pics.size)]
                    }
                    val wide = size * pic.width / pic.height.toFloat()
                    // A flat picture lying on the ground: its top (the toes) toward where it's going.
                    val node = ImageNode(
                        materialLoader = view.materialLoader,
                        bitmap = pic,
                        size = Size(wide, 0f, size),
                        center = Position(0f, 0f, 0f),
                    )
                    holder.addChildNode(node)
                    node.worldPosition = Position(px + lx * off, ground + 0.004f + i * 0.0005f, pz + lz * off)
                    node.worldRotation = Rotation(0f, yawDeg, 0f)
                    node.isVisible = false
                    prints += Print(node, now + i * 260L, node.position, node.quaternion)
                }
                // It's standing where they end (a stride on), out of sight for now.
                val (ex, ez, edir) = path.last()
                val endX = ex + edir.first * stride
                val endZ = ez + edir.second * stride
                val endPose = Pose.makeTranslation(if (onGround(endX, endZ)) endX else ex, ground, if (onGround(endX, endZ)) endZ else ez)
                val node = AnchorNode(view.engine, session.createAnchor(endPose))
                val wide = tallM * bitmap.width / bitmap.height.toFloat()
                val image = ImageNode(
                    materialLoader = view.materialLoader,
                    bitmap = bitmap,
                    size = Size(wide, tallM),
                    center = Position(0f, upM + tallM / 2f, 0f),
                )
                node.addChildNode(image)
                view.addChildNode(node)
                anchor = node
                cutout = image
                lastReport = null
                atX = 0f; atZ = 0f; toX = 0f; toZ = 0f; moveMs = 0L
                shown = 0f; shownTo = 0f
                image.isVisible = false
                view.planeRenderer.isVisible = false
                call.resolve(JSObject().put("placed", true).put("count", path.size).put("ms", path.size * 260))
            } catch (e: Throwable) {
                call.reject("Couldn't lay the tracks: ${e.message}")
            }
        }
    }

    private fun clearTracks(view: ARSceneView?) {
        prints.clear()
        trackAnchor?.let { a ->
            runCatching { view?.removeChildNode(a) }
            runCatching { a.destroy() }
        }
        trackAnchor = null
    }

    /**
     * Send it somewhere on the ground: `bearing` degrees from where you're facing (right is +),
     * `dist` meters from you, over `seconds` (0: there at once). Only onto ground ARCore has found
     * (it comes in closer if the spot isn't; doesn't move if nowhere fits).
     */
    @PluginMethod
    fun moveTo(call: PluginCall) {
        val bearing = call.getFloat("bearing") ?: 0f
        val dist = call.getFloat("dist") ?: 4f
        val seconds = call.getFloat("seconds") ?: 1f
        activity.runOnUiThread {
            val view = sceneView
            val a = anchor
            val frame = view?.frame
            if (view == null || a == null || frame == null || frame.camera.trackingState != TrackingState.TRACKING) {
                call.resolve(JSObject().put("moved", false))
                return@runOnUiThread
            }
            val cp = frame.camera.pose
            val (fx, fz) = flat(cp.zAxis.let { floatArrayOf(-it[0], -it[1], -it[2]) })
            val (rx, rz) = flat(cp.xAxis)
            val rad = Math.toRadians(bearing.toDouble())
            val dx = (fx * cos(rad) + rx * sin(rad)).toFloat()
            val dz = (fz * cos(rad) + rz * sin(rad)).toFloat()
            val ground = a.anchor.pose.ty()
            val planes = view.session?.getAllTrackables(Plane::class.java)?.filter {
                it.type == Plane.Type.HORIZONTAL_UPWARD_FACING && it.trackingState == TrackingState.TRACKING && abs(it.centerPose.ty() - ground) < 0.35f
            } ?: emptyList()
            var d = dist
            var spot: FloatArray? = null
            while (d >= 1.5f) {
                val world = floatArrayOf(cp.tx() + dx * d, ground, cp.tz() + dz * d)
                val p = Pose.makeTranslation(world[0], world[1], world[2])
                if (planes.any { it.isPoseInPolygon(p) }) {
                    spot = world
                    break
                }
                d *= 0.8f
            }
            if (spot == null) {
                call.resolve(JSObject().put("moved", false))
                return@runOnUiThread
            }
            val local = a.anchor.pose.inverse().transformPoint(spot)
            fromX = atX
            fromZ = atZ
            toX = local[0]
            toZ = local[2]
            moveStart = System.currentTimeMillis()
            moveMs = (seconds * 1000).toLong().coerceAtLeast(0)
            if (moveMs == 0L) {
                atX = toX
                atZ = toZ
            }
            call.resolve(JSObject().put("moved", true).put("dist", d.toDouble()))
        }
    }

    /** Duck out of sight (`up` false) or come back up, over `seconds`. */
    @PluginMethod
    fun duck(call: PluginCall) {
        val up = call.getBoolean("up") ?: false
        val seconds = (call.getFloat("seconds") ?: 0.35f).coerceAtLeast(0.05f)
        activity.runOnUiThread {
            shownTo = if (up) 1f else 0f
            shownPerMs = 1f / (seconds * 1000f)
            call.resolve()
        }
    }

    /** The test app's readout. */
    private fun debugInfo(view: ARSceneView, session: com.google.ar.core.Session): JSObject {
        val f3 = { p: io.github.sceneview.math.Position -> "%.2f,%.2f,%.2f".format(p.x, p.y, p.z) }
        val o = JSObject()
        val c = cutout
        val a = anchor
        o.put("shown", "%.2f→%.0f".format(shown, shownTo))
        o.put("creature", if (c == null) "none" else "vis=${c.isVisible} at=${f3(c.worldPosition)} scale=${f3(c.worldScale)}")
        o.put("anchor", if (a == null) "none" else "${a.anchor.trackingState} vis=${a.isVisible} at=${f3(a.worldPosition)}")
        o.put("camera", f3(view.cameraNode.worldPosition))
        val vis = prints.count { it.node.isVisible }
        o.put("prints", "${prints.size} (${vis} shown)" + (prints.firstOrNull()?.let { " first=${f3(it.node.worldPosition)} s=${f3(it.node.worldScale)}" } ?: ""))
        o.put("planes", session.getAllTrackables(Plane::class.java).count { it.trackingState == TrackingState.TRACKING })
        o.put("move", "at=%.2f,%.2f to=%.2f,%.2f".format(atX, atZ, toX, toZ))
        o.put("error", lastError ?: "")
        return o
    }

    /** The horizontal part of a direction, made unit length. */
    private fun flat(v: FloatArray): Pair<Float, Float> {
        val l = sqrt(v[0] * v[0] + v[2] * v[2]).coerceAtLeast(1e-4f)
        return Pair(v[0] / l, v[2] / l)
    }

    /** Each frame: pop the prints in, walk it toward where it's going (with a little step bob), duck or rise, and turn it to face you. */
    private fun stepScene() {
        val now = System.currentTimeMillis()
        // (Whole transforms set at once, never squashed to nothing: reading a rotation back out of
        // a flattened one breaks it, and the picture vanishes for good.)
        for (p in prints) {
            val k = ((now - p.at) / 220f).coerceIn(0f, 1f)
            p.node.isVisible = k > 0f
            val sc = 0.6f + 0.4f * k
            p.node.transform = Transform(p.pos, p.turn, Scale(sc, 1f, sc))
        }
        val node = cutout ?: return
        val dt = if (lastTick == 0L) 16L else (now - lastTick).coerceIn(0, 100)
        lastTick = now
        var bob = 0f
        if (moveMs > 0L) {
            val k = ((now - moveStart).toFloat() / moveMs).coerceIn(0f, 1f)
            val e = k * k * (3 - 2 * k)
            atX = fromX + (toX - fromX) * e
            atZ = fromZ + (toZ - fromZ) * e
            val legs = sqrt((toX - fromX) * (toX - fromX) + (toZ - fromZ) * (toZ - fromZ))
            if (k < 1f && legs > 0.05f && upM == 0f) {
                // Steps: faster legs for a dash.
                stepPhase += dt * (legs / (moveMs / 1000f)).coerceIn(0.8f, 6f) * 0.012f
                bob = abs(sin(stepPhase * Math.PI.toFloat())) * tallM * 0.025f
            }
            if (k >= 1f) moveMs = 0L
        }
        if (shown != shownTo) {
            val step = shownPerMs * dt
            shown = if (shown < shownTo) (shown + step).coerceAtMost(shownTo) else (shown - step).coerceAtLeast(shownTo)
        }
        // Ducking: ones on the ground sink down (squashing), floating ones shrink away; gone once
        // it's all the way down. Never squashed to nothing (see above).
        node.isVisible = shown > 0.03f
        val sh = 0.08f + 0.92f * shown
        val scale = if (upM > 0f) Scale(sh, sh, sh) else Scale(1f, sh, 1f)
        val drift = if (upM > 0f) sin(now / 700.0).toFloat() * 0.06f else 0f
        val pos = Position(atX, bob + drift, atZ)
        // Turned to face you (about the up axis only, so it stays standing).
        val view = sceneView
        val holder = anchor
        var turn = Quaternion()
        if (view != null && holder != null) {
            val cam = view.cameraNode.worldPosition
            val ap = holder.anchor.pose
            val at = ap.transformPoint(floatArrayOf(atX, 0f, atZ))
            val yaw = Math.toDegrees(atan2((cam.x - at[0]).toDouble(), (cam.z - at[2]).toDouble())).toFloat()
            turn = holder.getLocalQuaternion(Quaternion.fromEuler(Rotation(0f, yaw, 0f)))
        }
        node.transform = Transform(pos, turn, scale)
    }

    /** Take the photo: the camera picture with the creature in it, as a JPEG, and whether it was in the frame. */
    @PluginMethod
    fun snap(call: PluginCall) {
        val view = sceneView
        if (view == null) {
            call.reject("Not running")
            return
        }
        activity.runOnUiThread {
            val seen = seenNow(view) ?: JSObject().put("inView", false).put("dist", -1.0)
            val w = view.width
            val h = view.height
            if (w <= 0 || h <= 0) {
                call.reject("No picture")
                return@runOnUiThread
            }
            val shot = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val thread = HandlerThread("ar-snap").apply { start() }
            PixelCopy.request(view, shot, { result ->
                thread.quitSafely()
                if (result != PixelCopy.SUCCESS) {
                    call.reject("Couldn't take the picture ($result)")
                    return@request
                }
                // Not much bigger than the photo ends up (720 wide).
                val scale = 900f / w.coerceAtLeast(1)
                val small = if (scale < 1f) Bitmap.createScaledBitmap(shot, 900, (h * scale).toInt().coerceAtLeast(1), true) else shot
                val out = ByteArrayOutputStream()
                small.compress(Bitmap.CompressFormat.JPEG, 88, out)
                seen.put("image", "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                call.resolve(seen)
            }, Handler(thread.looper))
        }
    }

    /** Put the camera away and the page back as it was. */
    @PluginMethod
    fun stop(call: PluginCall) {
        activity.runOnUiThread {
            tearDown()
            call.resolve()
        }
    }

    override fun handleOnDestroy() {
        tearDown()
        super.handleOnDestroy()
    }

    private fun startFuzz(view: ARSceneView) {
        fuzzOn = true
        val thread = HandlerThread("ar-fuzz").apply { start() }
        fuzzThread = thread
        val handler = Handler(thread.looper)
        val ui = Handler(context.mainLooper)
        fun tick() {
            if (!fuzzOn) return
            val w = view.width
            val h = view.height
            if (w <= 0 || h <= 0 || view.holder.surface?.isValid != true) {
                handler.postDelayed({ tick() }, 100)
                return
            }
            val bw = fuzzWide
            val bh = (fuzzWide * h / w.toFloat()).toInt().coerceAtLeast(1)
            val turn = fuzzTurn
            var buf = fuzzBufs[turn]
            if (buf == null || buf.width != bw || buf.height != bh) {
                buf = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
                fuzzBufs[turn] = buf
            }
            val target = buf!!
            try {
                PixelCopy.request(view, target, { result ->
                    if (result == PixelCopy.SUCCESS && fuzzOn) {
                        smear(target)
                        ui.post {
                            val iv = fuzzView ?: return@post
                            val d = android.graphics.drawable.BitmapDrawable(context.resources, target).apply { isFilterBitmap = true }
                            iv.setImageDrawable(d)
                            iv.visibility = android.view.View.VISIBLE
                        }
                        fuzzTurn = 1 - turn
                    }
                    handler.postDelayed({ tick() }, 70)
                }, handler)
            } catch (e: Throwable) {
                handler.postDelayed({ tick() }, 200)
            }
        }
        handler.post { tick() }
    }

    private val noise = java.util.Random()

    /** The trail-cam look on the tiny picture: blurred, dim, washed out and grainy. */
    private fun smear(b: Bitmap) {
        val w = b.width
        val h = b.height
        val px = IntArray(w * h)
        b.getPixels(px, 0, w, 0, 0, w, h)
        val tmp = IntArray(w * h)
        repeat(0) {
            boxPass(px, tmp, w, h, 1, 0)
            boxPass(tmp, px, w, h, 0, 1)
        }
        for (i in px.indices) {
            val c = px[i]
            var r = (c shr 16) and 0xff
            var g = (c shr 8) and 0xff
            var bl = c and 0xff
            val grey = (r * 30 + g * 59 + bl * 11) / 100
            // Mostly grey, a little contrast lost, darker, and grain.
            val n = (noise.nextGaussian() * 9).toInt()
            r = ((grey * 0.45 + r * 0.55) * 0.82 + 14 + n).toInt().coerceIn(0, 255)
            g = ((grey * 0.45 + g * 0.55) * 0.82 + 14 + n).toInt().coerceIn(0, 255)
            bl = ((grey * 0.45 + bl * 0.55) * 0.82 + 10 + n).toInt().coerceIn(0, 255)
            px[i] = (0xff shl 24) or (r shl 16) or (g shl 8) or bl
        }
        b.setPixels(px, 0, w, 0, 0, w, h)
    }

    /** One step of a 3-wide box blur, along x (dx=1) or y (dy=1). */
    private fun boxPass(src: IntArray, dst: IntArray, w: Int, h: Int, dx: Int, dy: Int) {
        for (y in 0 until h) for (x in 0 until w) {
            var r = 0
            var g = 0
            var b = 0
            for (k in -1..1) {
                val xx = (x + k * dx).coerceIn(0, w - 1)
                val yy = (y + k * dy).coerceIn(0, h - 1)
                val c = src[yy * w + xx]
                r += (c shr 16) and 0xff
                g += (c shr 8) and 0xff
                b += c and 0xff
            }
            dst[y * w + x] = (0xff shl 24) or ((r / 3) shl 16) or ((g / 3) shl 8) or (b / 3)
        }
    }

    private fun stopFuzz() {
        fuzzOn = false
        fuzzThread?.quitSafely()
        fuzzThread = null
        fuzzView?.let { (it.parent as? ViewGroup)?.removeView(it) }
        fuzzView = null
        fuzzBufs = arrayOfNulls(2)
    }

    private fun tearDown() {
        stopFuzz()
        clearTracks(sceneView)
        anchor?.let { runCatching { it.destroy() } }
        anchor = null
        cutout = null
        sceneView?.let { view ->
            (view.parent as? ViewGroup)?.removeView(view)
            runCatching { view.destroy() }
        }
        sceneView = null
        floorFound = false
        runCatching { bridge.webView.setBackgroundColor(restoreColor) }
    }

    /** Is the creature's middle on screen right now, and how far away is it (meters)? */
    private fun seenNow(view: ARSceneView): JSObject? {
        val a = anchor ?: return null
        val frame = view.frame ?: return null
        val cam = frame.camera
        if (cam.trackingState != TrackingState.TRACKING) return JSObject().put("inView", false).put("dist", -1.0).put("bearing", 0.0)
        val at = cutout?.worldPosition
        val px = at?.x ?: a.anchor.pose.tx()
        val py = at?.y ?: a.anchor.pose.ty()
        val pz = at?.z ?: a.anchor.pose.tz()
        val proj = FloatArray(16)
        val viewM = FloatArray(16)
        val both = FloatArray(16)
        cam.getProjectionMatrix(proj, 0, 0.1f, 200f)
        cam.getViewMatrix(viewM, 0)
        Matrix.multiplyMM(both, 0, proj, 0, viewM, 0)
        val p = floatArrayOf(px, py + (upM + tallM / 2f) * shown, pz, 1f)
        val clip = FloatArray(4)
        Matrix.multiplyMV(clip, 0, both, 0, p, 0)
        val inFrame = clip[3] > 0f && Math.abs(clip[0] / clip[3]) < 0.8f && Math.abs(clip[1] / clip[3]) < 0.95f
        val inView = shown > 0.35f && inFrame
        val cp = cam.pose
        val vx = px - cp.tx()
        val vz = pz - cp.tz()
        val dist = hypot(vx.toDouble(), vz.toDouble())
        val (fx, fz) = flat(cp.zAxis.let { floatArrayOf(-it[0], -it[1], -it[2]) })
        val (rx, rz) = flat(cp.xAxis)
        val bearing = Math.toDegrees(atan2((vx * rx + vz * rz).toDouble(), (vx * fx + vz * fz).toDouble()))
        return JSObject().put("inView", inView).put("dist", dist).put("bearing", bearing).put("shown", shown > 0.35f).put("spotInView", inFrame)
    }
}
