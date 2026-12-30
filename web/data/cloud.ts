import { late } from "../late";
import { LOCALE, T } from "../i18n";
import { isLocked, native } from "../core/util";
import { S, db } from "../core/model";
import { card, closePop, confirmBox, el, notify, popup, section, select, toast } from "../ui/dom";
import { cloudDirty, needsBase, setCloudDirty, storageBroken } from "./storage";
import { backupOps } from "./moneymanager";

/* Backup to a "Talers" folder on Google Drive. The copies are prepared here, DriveSync.java
   uploads them: on a schedule or on request. */
export const drive = () => (native && native.driveStatus ? JSON.parse(native.driveStatus()) : null);

/** staged: a new copy is ready to upload; skipped: nothing to stage; failed: see the notice. */
export type StageResult = "staged" | "skipped" | "failed";

/**
 * Hands the records to DriveSync.java as the next copy to upload, with a Money Manager file when
 * one can be built. The copy staged before stays until this one is complete, and the records stay
 * marked as changed until staging succeeded.
 */
export function stageCloud(force?: boolean): StageResult {
  const d = drive();
  /* an empty database (just reset) must not become the newest copy */
  if (!d || !d.account || storageBroken || isLocked() || !db?.tx.length || !(force || cloudDirty))
    return "skipped";
  /* without the last imported Money Manager file a correct one cannot be built: none is wanted */
  const withMmbak = !needsBase();
  let ops = "[]";
  if (withMmbak) {
    try {
      ops = JSON.stringify(backupOps());
    } catch (e) {
      notify(driveMessage("Money Manager: " + (e instanceof Error ? e.message : String(e))));
      return "failed";
    }
  }
  const error: string = native.driveStage(JSON.stringify(db), ops, withMmbak);
  if (error) {
    notify(driveMessage(error));
    return "failed";
  }
  setCloudDirty(false);
  return "staged";
}
/* the Android shell stages a copy whenever the app goes to the background */
window.stageCloud = stageCloud;
export const redrawDrive = () => {
  if (S.tab === "settings" && (!S.edited || S.edited === "drive")) late.draw();
};
window.onDrive = () => {
  redrawDrive();
  const d = drive();
  if (d && d.error) notify(driveMessage(d.error));
};
window.onDriveConnected = () => {
  if (stageCloud(true) !== "failed") native.driveNow();
  redrawDrive();
  toast(T("Google Диск подключён"));
};
export const driveMessage = e =>
  T("Google Диск: не получилось. ") +
  (/UNREGISTERED|DEVELOPER|BadAuthentication|ServiceDisabled|accessNotConfigured|has not been used/i.test(
    e
  )
    ? T("Проверьте настройку проекта в Google Cloud. ")
    : e === "consent"
      ? T("Войдите ещё раз. ")
      : "") +
  "(" +
  e +
  ")";
window.onDriveError = e => notify(driveMessage(e));
window.onDriveList = text => {
  const files = JSON.parse(text);
  if (!files.length) return notify(T("В папке Talers пока нет копий."));
  popup(
    el("h2", {}, T("Копии на Диске")),
    el(
      "div",
      { class: "options" },
      ...files.map(f =>
        el(
          "button",
          {
            type: "button",
            class: "drive-file",
            onclick: () => {
              closePop();
              toast(T("Скачиваю…"));
              native.driveRestore(f.id);
            },
          },
          f.name
        )
      )
    ),
    el("button", { type: "button", class: "sec", onclick: closePop }, T("Отмена"))
  );
};
export function driveSection(v) {
  const d = drive();
  if (!d) return;
  const when = d.last
    ? new Date(d.last).toLocaleString(LOCALE, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  v.append(
    section(T("Google Диск")),
    d.account
      ? card(
          el(
            "small",
            { style: "display:block;margin-bottom:10px" },
            d.account + " · " + (when ? T("Сохранено: ") + when : T("Копий ещё не было"))
          ),
          d.error
            ? el(
                "small",
                { class: "out", style: "display:block;margin-bottom:10px" },
                driveMessage(d.error)
              )
            : null,
          el("small", {}, T("Автоматический бэкап")),
          select(
            String(d.every),
            [
              ["0", T("Выключен")],
              ["1", T("Каждый день")],
              ["7", T("Раз в неделю")],
            ],
            n => {
              native.driveEvery(+n);
              stageCloud(true);
            }
          ),
          el(
            "button",
            {
              class: "main",
              onclick: () => {
                const staged = stageCloud(true);
                if (staged === "failed") return;
                if (staged === "skipped") return toast(T("Записей нет"));
                toast(T("Отправляю…"));
                native.driveNow();
              },
            },
            T("Сохранить на Диск сейчас")
          ),
          el(
            "button",
            {
              class: "sec",
              onclick: () => {
                toast(T("Загружаю список…"));
                native.driveList();
              },
            },
            T("Восстановить с Диска")
          ),
          el(
            "button",
            {
              class: "sec out",
              onclick: () =>
                confirmBox(T("Отключить Google Диск? Файлы на Диске останутся."), () => {
                  native.driveDisconnect();
                  late.draw();
                }),
            },
            T("Отключить")
          )
        )
      : card(
          el(
            "small",
            { style: "display:block;margin-bottom:10px" },
            T(
              "Копии складываются в папку Talers. Приложению доступны только файлы, которые оно создало само. Фото не копируются."
            )
          ),
          d.error
            ? el(
                "small",
                { class: "out", style: "display:block;margin-bottom:10px" },
                driveMessage(d.error)
              )
            : null,
          el(
            "button",
            { class: "main", onclick: () => native.driveConnect() },
            T("Войти через Google")
          )
        )
  );
}
