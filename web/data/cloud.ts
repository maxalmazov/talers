import { late } from "../late";
import { LOCALE, T } from "../i18n";
import { native } from "../core/util";
import { S, db } from "../core/model";
import { card, closePop, confirmBox, el, notify, popup, section, select, toast } from "../ui/dom";
import { cloudDirty, needsBase, setCloudDirty, storageBroken } from "./storage";
import { backupOps } from "./moneymanager";

/* Backup to a "Talers" folder on Google Drive. The copies are prepared here, DriveSync.java
   uploads them: on a schedule or on request. */
export const drive = () => (native && native.driveStatus ? JSON.parse(native.driveStatus()) : null);
export function stageCloud(force) {
  const d = drive();
  /* an empty database (just reset) must not become the newest copy */
  if (!d || !d.account || storageBroken || !db.tx.length || !(force || cloudDirty)) return false;
  let ops = "";
  try {
    if (!needsBase()) ops = JSON.stringify(backupOps());
  } catch {
    // ignore: best effort
  }
  native.driveStage(JSON.stringify(db), ops);
  setCloudDirty(false);
  return true;
}
export const redrawDrive = () => {
  if (S.tab === "settings" && (!S.edited || S.edited === "drive")) late.draw();
};
window.onDrive = () => {
  redrawDrive();
  const d = drive();
  if (d && d.error) notify(driveMessage(d.error));
};
window.onDriveConnected = () => {
  stageCloud(true);
  native.driveNow();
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
                if (!stageCloud(true)) return toast(T("Записей нет"));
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
