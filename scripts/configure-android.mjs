import fs from "node:fs";
import path from "node:path";

const mode = process.argv[2] || "post-add";

if (mode === "pre-add") {
  const cfgPath = "capacitor.config.json";
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const targetUrl = (process.env.INPUT_URL || process.env.VAR_URL || "").trim();
  if (targetUrl) {
    cfg.server = { url: targetUrl, cleartext: false };
    console.log("Configured Capacitor server.url:", targetUrl);
  } else {
    delete cfg.server;
    console.log("Packaging local dist bundle with zero-config default API endpoint.");
  }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  process.exit(0);
}

const manifestPath = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, "utf8");
  const perms = [
    "android.permission.INTERNET",
    "android.permission.RECORD_AUDIO",
    "android.permission.MODIFY_AUDIO_SETTINGS",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_MEDIA_AUDIO",
    "android.permission.READ_EXTERNAL_STORAGE",
  ];
  for (const p of perms) {
    if (!xml.includes(p)) {
      xml = xml.replace(
        "<application",
        `    <uses-permission android:name="${p}" />\n    <application`
      );
    }
  }
  fs.writeFileSync(manifestPath, xml, "utf8");
  console.log("Updated AndroidManifest.xml permissions.");
}

const mainActivityPath = path.join(
  "android",
  "app",
  "src",
  "main",
  "java",
  "com",
  "turjuman",
  "live",
  "MainActivity.java"
);

if (fs.existsSync(mainActivityPath)) {
  const javaCode = [
    "package com.turjuman.live;",
    "",
    "import android.os.Bundle;",
    "import androidx.core.view.WindowCompat;",
    "import com.getcapacitor.BridgeActivity;",
    "",
    "public class MainActivity extends BridgeActivity {",
    "  @Override",
    "  public void onCreate(Bundle savedInstanceState) {",
    "    super.onCreate(savedInstanceState);",
    "    WindowCompat.setDecorFitsSystemWindows(getWindow(), true);",
    "  }",
    "}",
    "",
  ].join("\n");
  fs.writeFileSync(mainActivityPath, javaCode, "utf8");
  console.log("Updated MainActivity.java for safe-area layout.");
}
