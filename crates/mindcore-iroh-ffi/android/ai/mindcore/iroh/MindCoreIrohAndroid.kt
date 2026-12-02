package ai.mindcore.iroh

import android.content.Context

/** Call from Application.onCreate before any endpoint is bound. */
object MindCoreIrohAndroid {
    init { System.loadLibrary("mindcore_iroh_ffi") }

    fun install(context: Context) = installNative(context.applicationContext)

    @JvmStatic private external fun installNative(application: Context)
}
