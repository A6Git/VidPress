package com.antoninnovatica.xfiler;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

/** Xfiler — AntonInnovaticA Labs */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(XfilerNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
