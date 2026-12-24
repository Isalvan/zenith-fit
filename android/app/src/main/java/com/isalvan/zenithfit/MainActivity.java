package com.isalvan.zenithfit;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onStart() {
        super.onStart();
        AutoUpdate.onStart(this);
    }

    @Override
    public void onStop() {
        AutoUpdate.onStop();
        super.onStop();
    }
}
