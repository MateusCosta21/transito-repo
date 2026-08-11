package br.com.diariodeestrada.app;

import android.location.Address;
import android.location.Geocoder;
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
}
