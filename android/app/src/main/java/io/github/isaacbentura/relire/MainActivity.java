package io.github.isaacbentura.relire;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PdfImportPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
