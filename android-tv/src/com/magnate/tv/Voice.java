package com.magnate.tv;

import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** El narrador con la voz de Android: el WebView no ofrece speechSynthesis. */
class Voice {
    private final WebView web;
    private final TextToSpeech tts;
    private volatile String list = "[]";
    private String chosen = "";
    // Hablar con el motor de voz tarda: en su propio hilo no frena la imagen
    private final HandlerThread thread = new HandlerThread("voz");
    private final Handler queue;

    Voice(WebView w) {
        web = w;
        thread.start();
        queue = new Handler(thread.getLooper());
        tts = new TextToSpeech(w.getContext().getApplicationContext(), new TextToSpeech.OnInitListener() {
            @Override public void onInit(int status) { if (status == TextToSpeech.SUCCESS) start(); }
        });
    }

    private void start() {
        tts.setLanguage(new Locale("es", "ES"));
        tts.setPitch(1.04f);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { ended(id); }
            @Override public void onError(String id) { ended(id); }
        });
        final android.speech.tts.Voice main = tts.getDefaultVoice();
        List<android.speech.tts.Voice> all = new ArrayList<>();
        if (tts.getVoices() != null) for (android.speech.tts.Voice v : tts.getVoices()) {
            if (v.getLocale().getLanguage().equals("es") && !v.isNetworkConnectionRequired()
                && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) all.add(v);
        }
        // Primero las de España, y entre ellas la que la tele usa por defecto
        Collections.sort(all, new Comparator<android.speech.tts.Voice>() {
            private int rank(android.speech.tts.Voice v) {
                return ("ES".equals(v.getLocale().getCountry()) ? 0 : 4) + (v.equals(main) ? 0 : v.getName().endsWith("-language") ? 1 : 2);
            }
            @Override public int compare(android.speech.tts.Voice a, android.speech.tts.Voice b) {
                int d = rank(a) - rank(b);
                return d != 0 ? d : a.getName().compareTo(b.getName());
            }
        });
        JSONArray out = new JSONArray();
        try {
            for (android.speech.tts.Voice v : all) {
                String country = v.getLocale().getDisplayCountry(new Locale("es", "ES"));
                out.put(new JSONObject().put("voiceURI", v.getName()).put("lang", v.getLocale().toLanguageTag())
                    .put("name", "Voz " + (out.length() + 1) + (country.isEmpty() ? "" : " (" + country + ")")));
            }
        } catch (JSONException e) { return; }
        list = out.toString();
        run("window.magnateVozLista&&magnateVozLista()");
    }

    private void run(final String js) {
        web.post(new Runnable() { @Override public void run() { web.evaluateJavascript(js, null); } });
    }
    private void ended(String id) { if (id.matches("[0-9]+")) run("window.magnateVozFin&&magnateVozFin('" + id + "')"); }

    @JavascriptInterface public String voices() { return list; }

    @JavascriptInterface public void speak(final String text, final String id, final String name, final float rate, final float volume) {
        queue.post(new Runnable() { @Override public void run() { say(text, id, name, rate, volume); } });
    }
    private void say(String text, String id, String name, float rate, float volume) {
        if (!name.equals(chosen) && tts.getVoices() != null) {
            for (android.speech.tts.Voice v : tts.getVoices()) if (v.getName().equals(name)) { tts.setVoice(v); chosen = name; }
        }
        tts.setSpeechRate(rate);
        Bundle b = new Bundle();
        b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, b, id) != TextToSpeech.SUCCESS) ended(id);
    }

    @JavascriptInterface public void stop() { queue.post(new Runnable() { @Override public void run() { tts.stop(); } }); }

    void close() { thread.quit(); tts.stop(); tts.shutdown(); }
}
