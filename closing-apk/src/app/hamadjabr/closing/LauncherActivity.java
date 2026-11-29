package app.hamadjabr.closing;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;

import java.util.List;

/**
 * غلاف صغير يفتح صفحة الإقفال بملء الشاشة داخل المتصفح (Trusted Web Activity) بلا مكتبات:
 * نرتبط بخدمة التبويبات المخصّصة في المتصفح، ننشئ جلسة، ثم نفتح الرابط بها.
 * أي تعثّر في أي خطوة ينتهي بفتح الرابط فتحاً عادياً، فالتطبيق لا يبقى بلا عمل.
 */
public class LauncherActivity extends Activity {
    private static final String URL = "https://voicetask-swart.vercel.app/closing/";
    private static final String ACTION_SERVICE = "android.support.customtabs.action.CustomTabsService";
    private static final String DESC_SERVICE = "android.support.customtabs.ICustomTabsService";
    private static final String DESC_CALLBACK = "android.support.customtabs.ICustomTabsCallback";
    private static final String EXTRA_SESSION = "android.support.customtabs.extra.SESSION";
    private static final String EXTRA_TWA = "android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY";
    private static final int TRANSACTION_NEW_SESSION = IBinder.FIRST_CALL_TRANSACTION + 2;
    private static final int TRANSACTION_EXTRA_CALLBACK_WITH_RESULT = IBinder.FIRST_CALL_TRANSACTION + 6;

    /** طرف ICustomTabsCallback: لا نحتاج أحداثه، نردّ فقط ردّاً سليماً. ثابت ليعيش بعد إغلاق الواجهة. */
    private static final Binder CALLBACK = new Binder() {
        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) {
            if (code == INTERFACE_TRANSACTION) {
                if (reply != null) reply.writeString(DESC_CALLBACK);
                return true;
            }
            if (reply != null) {
                reply.writeNoException();
                if (code == TRANSACTION_EXTRA_CALLBACK_WITH_RESULT) reply.writeInt(0);
            }
            return true;
        }
    };

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ServiceConnection connection;
    private boolean launched;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final String provider = pickProvider();
        if (provider == null) {
            launch(null, false);
            return;
        }
        connection = new ServiceConnection() {
            @Override
            public void onServiceConnected(ComponentName name, IBinder service) {
                boolean session = false;
                try {
                    session = newSession(service);
                } catch (Throwable ignored) {
                }
                launch(provider, session);
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
            }
        };
        boolean bound = false;
        try {
            Intent intent = new Intent(ACTION_SERVICE).setPackage(provider);
            bound = bindService(intent, connection, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
        } catch (Throwable ignored) {
        }
        if (!bound) {
            launch(provider, false);
            return;
        }
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                launch(provider, false);
            }
        }, 3000);
    }

    /** المتصفح الذي يدعم التبويبات المخصّصة: Chrome إن وُجد، وإلا أول متصفح يدعمها. */
    private String pickProvider() {
        try {
            List<ResolveInfo> services = getPackageManager().queryIntentServices(new Intent(ACTION_SERVICE), 0);
            String first = null;
            for (ResolveInfo info : services) {
                if (info.serviceInfo == null) continue;
                String pkg = info.serviceInfo.packageName;
                if ("com.android.chrome".equals(pkg)) return pkg;
                if (first == null) first = pkg;
            }
            return first;
        } catch (Throwable t) {
            return null;
        }
    }

    private static boolean newSession(IBinder service) throws Exception {
        Parcel data = Parcel.obtain();
        Parcel reply = Parcel.obtain();
        try {
            data.writeInterfaceToken(DESC_SERVICE);
            data.writeStrongBinder(CALLBACK);
            service.transact(TRANSACTION_NEW_SESSION, data, reply, 0);
            reply.readException();
            return reply.readInt() != 0;
        } finally {
            data.recycle();
            reply.recycle();
        }
    }

    private void launch(String provider, boolean session) {
        if (launched) return;
        launched = true;
        handler.removeCallbacksAndMessages(null);
        Uri uri = Uri.parse(URL);
        boolean started = false;
        if (provider != null) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri).setPackage(provider);
                Bundle extras = new Bundle();
                extras.putBinder(EXTRA_SESSION, session ? CALLBACK : null);
                intent.putExtras(extras);
                if (session) intent.putExtra(EXTRA_TWA, true);
                startActivity(intent);
                started = true;
            } catch (Throwable ignored) {
            }
        }
        if (!started) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Throwable ignored) {
            }
        }
        finish();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (connection != null) {
            try {
                unbindService(connection);
            } catch (Throwable ignored) {
            }
            connection = null;
        }
        super.onDestroy();
    }
}
