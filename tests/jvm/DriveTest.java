package by.finance.app;

public class DriveTest {
    public static void main(String[] a) throws Exception {
        Drive d = new Drive(a[0], "tok");
        String folder = d.folder();
        d.upload(folder, "Talers-2026-12-12.json", "one".getBytes("UTF-8"));
        d.upload(folder, "Talers-2026-12-13.json", "two".getBytes("UTF-8"));
        d.upload(folder, "Talers-2026-12-13.json", "three".getBytes("UTF-8"));
        if (!d.folder().equals(folder)) throw new AssertionError("second folder");
        String id = d.list(folder).getJSONObject(0).getString("id");
        System.out.println(d.list(folder).length() + " " + new String(d.download(id), "UTF-8"));
        d.prune(folder, ".json", 1);
        System.out.println(d.list(folder).length() + " " + d.list(folder).getJSONObject(0).getString("name"));
        try { new Drive(a[0], "bad").folder(); }
        catch (Drive.Unauthorized e) { System.out.println("unauthorized"); }
    }
}
