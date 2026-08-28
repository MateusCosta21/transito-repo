package br.com.diariodeestrada.app;

import android.location.Address;
import android.location.Geocoder;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

@CapacitorPlugin(name = "DestinationResolver")
public class DestinationResolverPlugin extends Plugin {
    @PluginMethod
    public void resolve(PluginCall call) {
        String query = call.getString("query");
        if (query == null || query.isBlank()) {
            call.reject("Endereço vazio");
            return;
        }
        new Thread(() -> {
            try {
                List<Address> results = new Geocoder(getContext()).getFromLocationName(query, 1);
                if (results == null || results.isEmpty()) {
                    call.reject("Endereço não encontrado");
                    return;
                }
                Address address = results.get(0);
                JSObject response = new JSObject();
                response.put("latitude", address.getLatitude());
                response.put("longitude", address.getLongitude());
                call.resolve(response);
            } catch (Exception error) {
                call.reject("Não foi possível resolver o endereço", error);
            }
        }).start();
    }

    /**
     * Address suggestions from Android's own geocoder — no external service and no key, so
     * typing a destination costs nothing and works with whatever the device already trusts.
     */
    @PluginMethod
    public void suggest(PluginCall call) {
        String query = call.getString("query");
        JSObject empty = new JSObject();
        empty.put("suggestions", new JSArray());
        // Below a few characters the geocoder answers with noise, and every keystroke is a
        // network round trip on most devices.
        if (query == null || query.trim().length() < 4) {
            call.resolve(empty);
            return;
        }
        new Thread(() -> {
            try {
                List<Address> results = new Geocoder(getContext()).getFromLocationName(query, 5);
                JSArray suggestions = new JSArray();
                if (results != null) {
                    for (Address address : results) {
                        String label = address.getAddressLine(0);
                        if (label == null || label.isBlank()) continue;
                        JSObject item = new JSObject();
                        item.put("label", label);
                        item.put("latitude", address.getLatitude());
                        item.put("longitude", address.getLongitude());
                        suggestions.put(item);
                    }
                }
                JSObject response = new JSObject();
                response.put("suggestions", suggestions);
                call.resolve(response);
            } catch (Exception error) {
                // A failed lookup is silence, not an error: the typed text still works.
                call.resolve(empty);
            }
        }).start();
    }
}
