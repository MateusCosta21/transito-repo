package br.com.diariodeestrada.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.location.Location;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeBackgroundUpload")
public class NativeBackgroundUploadPlugin extends Plugin {
    private static final String LOCATION_ACTION = "com.capgo.capacitor_background_geolocation.broadcast";
    private static final String PREFERENCES = "native-trip-upload";
    private static final String PENDING = "pending";
    private static final String TIMESTAMP_PATTERN = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'";
    private final Object queueLock = new Object();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private BroadcastReceiver receiver;
    private SharedPreferences preferences;
    private volatile String tripId;
    private volatile String apiBaseUrl;
    // The upload runs outside the WebView, so it carries its own copy of the session
    // token: nothing it sends goes through the bridge that holds the browser's storage.
    private volatile String authorization;

    @Override
    public void load() {
        preferences = getContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                Location location = intent.getParcelableExtra("location");
                String currentTripId = tripId;
                if (location == null || currentTripId == null) return;
                enqueue(currentTripId, location);
                executor.execute(NativeBackgroundUploadPlugin.this::flush);
            }
        };
        LocalBroadcastManager.getInstance(getContext()).registerReceiver(receiver, new IntentFilter(LOCATION_ACTION));
    }

    @PluginMethod
    public void configure(PluginCall call) {
        String requestedTripId = call.getString("tripId");
        String requestedApiBaseUrl = call.getString("apiBaseUrl");
        String requestedToken = call.getString("authToken");
        if (
            requestedTripId == null ||
            requestedApiBaseUrl == null ||
            !requestedApiBaseUrl.startsWith("https://") ||
            requestedToken == null ||
            requestedToken.isEmpty()
        ) {
            call.reject("Trip, HTTPS API URL and session token are required");
            return;
        }
        tripId = requestedTripId;
        apiBaseUrl = requestedApiBaseUrl.replaceAll("/+$", "");
        authorization = "Bearer " + requestedToken;
        executor.execute(this::flush);
        call.resolve();
    }

    private void enqueue(String currentTripId, Location location) {
        try {
            JSONObject point = new JSONObject();
            point.put("tripId", currentTripId);
            point.put("clientPointId", clientPointId(location.getTime()));
            point.put("latitude", location.getLatitude());
            point.put("longitude", location.getLongitude());
            point.put("recordedAt", timestamp(location.getTime()));
            point.put("accuracyM", location.getAccuracy());
            if (location.hasSpeed()) point.put("speedMps", location.getSpeed());
            if (location.hasAltitude()) point.put("altitudeM", location.getAltitude());
            synchronized (queueLock) {
                JSONArray pending = pending();
                pending.put(point);
                preferences.edit().putString(PENDING, pending.toString()).apply();
            }
        } catch (Exception ignored) {}
    }

    private void flush() {
        String currentApiBaseUrl = apiBaseUrl;
        String currentAuthorization = authorization;
        if (currentApiBaseUrl == null || currentAuthorization == null) return;
        JSONArray batch;
        synchronized (queueLock) {
            JSONArray all = pending();
            if (all.length() == 0) return;
            batch = new JSONArray();
            String firstTripId = all.optJSONObject(0).optString("tripId");
            for (int index = 0; index < all.length() && batch.length() < 100; index++) {
                JSONObject row = all.optJSONObject(index);
                if (row == null || !firstTripId.equals(row.optString("tripId"))) break;
                batch.put(row);
            }
        }
        if (batch.length() == 0) return;
        String batchTripId = batch.optJSONObject(0).optString("tripId");
        try {
            JSONArray locations = new JSONArray();
            Set<String> sentIds = new HashSet<>();
            for (int index = 0; index < batch.length(); index++) {
                JSONObject row = new JSONObject(batch.getJSONObject(index).toString());
                sentIds.add(row.getString("clientPointId"));
                row.remove("tripId");
                locations.put(row);
            }
            JSONObject payload = new JSONObject().put("locations", locations);
            HttpURLConnection connection = (HttpURLConnection) new URL(
                currentApiBaseUrl + "/trips/" + batchTripId + "/locations"
            ).openConnection();
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(15_000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", currentAuthorization);
            connection.setDoOutput(true);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            connection.disconnect();
            // 401 means this token will never be accepted again, so the queue is held for a
            // later configure() with a fresh one rather than discarded.
            if ((status >= 200 && status < 300) || status == 409) remove(sentIds);
        } catch (Exception ignored) {}
    }

    private JSONArray pending() {
        try {
            return new JSONArray(preferences.getString(PENDING, "[]"));
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    private void remove(Set<String> sentIds) {
        synchronized (queueLock) {
            JSONArray all = pending();
            JSONArray remaining = new JSONArray();
            for (int index = 0; index < all.length(); index++) {
                JSONObject row = all.optJSONObject(index);
                if (row != null && !sentIds.contains(row.optString("clientPointId"))) remaining.put(row);
            }
            preferences.edit().putString(PENDING, remaining.toString()).apply();
        }
        flush();
    }

    /**
     * Must match JavaScript's Date.prototype.toISOString() byte for byte: the API compares
     * recordedAt as a string, so a point serialised differently by the two senders is
     * rejected as divergent. java.time is unavailable below API 26 without desugaring.
     */
    private String timestamp(long time) {
        SimpleDateFormat format = new SimpleDateFormat(TIMESTAMP_PATTERN, Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date(time));
    }

    private String clientPointId(long time) {
        return String.format(Locale.US, "00000000-0000-4000-8000-%012x", time & 0xffffffffffffL);
    }

    @Override
    protected void handleOnDestroy() {
        if (receiver != null) LocalBroadcastManager.getInstance(getContext()).unregisterReceiver(receiver);
        executor.shutdown();
        super.handleOnDestroy();
    }
}
