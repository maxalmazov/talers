package by.finance.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;

/**
 * What the computer may ask of Claude on the phone's key: the models of the assistant, no longer
 * answers than it asks for, a conversation of a bounded size and only the app's own tools.
 */
final class ClaudeLimit {
    /** The same list as MODELS in data/assistant.js (tests/rights_test.py keeps them equal). */
    static final List<String> MODELS = Arrays.asList("claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5");
    static final int MAX_TOKENS = 8000, MAX_CHARS = 1000000;
    private static final List<String> FIELDS = Arrays.asList("model", "max_tokens", "system", "tools", "messages");

    /** 0 to send it, otherwise the HTTP status to answer with: 413 too long, 400 not the assistant's. */
    static int refusal(String body) {
        if (body.length() > MAX_CHARS) return 413;
        try {
            JSONObject o = new JSONObject(body);
            for (Iterator<?> keys = o.keys(); keys.hasNext(); )
                if (!FIELDS.contains((String) keys.next())) return 400;
            int tokens = o.getInt("max_tokens");
            if (!MODELS.contains(o.getString("model")) || tokens < 1 || tokens > MAX_TOKENS) return 400;
            // a tool with a "type" is one of the service's own (web search and the like), paid for by use
            JSONArray tools = o.optJSONArray("tools");
            if (o.has("tools") && tools == null) return 400;
            for (int i = 0; tools != null && i < tools.length(); i++)
                if (tools.getJSONObject(i).has("type")) return 400;
            return 0;
        } catch (JSONException e) {
            return 400;
        }
    }
}
