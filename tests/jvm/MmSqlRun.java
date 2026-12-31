import by.finance.app.MmSqlAccess;

/** Prints the queries of MmSql.java ("queries"), or the statements for the changes read from standard input. */
public class MmSqlRun {
    public static void main(String[] args) throws Exception {
        if (args.length > 0) System.out.println(MmSqlAccess.queries());
        else System.out.println(MmSqlAccess.statements(new String(System.in.readAllBytes(), "UTF-8")));
    }
}
