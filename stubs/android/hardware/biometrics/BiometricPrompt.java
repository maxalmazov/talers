package android.hardware.biometrics;

import android.content.Context;
import android.content.DialogInterface;
import android.os.CancellationSignal;
import java.util.concurrent.Executor;

/** Compile-time shape of the API 28 class; the build's android.jar is older. Never packaged. */
public class BiometricPrompt {
    public static class Builder {
        public Builder(Context context) { }
        public Builder setTitle(CharSequence title) { return this; }
        public Builder setNegativeButton(CharSequence text, Executor executor, DialogInterface.OnClickListener listener) { return this; }
        public BiometricPrompt build() { return null; }
    }
    public static class AuthenticationResult { }
    public abstract static class AuthenticationCallback {
        public void onAuthenticationError(int errorCode, CharSequence errString) { }
        public void onAuthenticationSucceeded(AuthenticationResult result) { }
        public void onAuthenticationFailed() { }
    }
    public void authenticate(CancellationSignal cancel, Executor executor, AuthenticationCallback callback) { }
}
