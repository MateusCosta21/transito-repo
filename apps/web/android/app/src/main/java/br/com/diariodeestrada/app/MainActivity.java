package br.com.diariodeestrada.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DestinationResolverPlugin.class);
        registerPlugin(NotificationPermissionPlugin.class);
        registerPlugin(NativeBackgroundUploadPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
