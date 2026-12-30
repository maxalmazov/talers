/*
 * The records cannot be read. Nothing is written until the user has chosen: restore a copy, save the
 * damaged file, or start anew. The file itself is put aside by the phone, never deleted.
 */
import { T } from "../i18n";
import { native } from "../core/util";
import { drive } from "../data/cloud";
import { confirmBox, el, notify } from "../ui/dom";

const button = (kind, text, onclick) =>
  el("button", { type: "button", class: kind, onclick }, text);
const reload = () => location.reload();

export function showDamaged() {
  document.body.classList.add("damaged");
  /* on a computer there is nothing to choose: the file and the copies are with the phone */
  const nodes = window.PC
    ? [
        el(
          "p",
          {},
          T("Данные на телефоне не читаются. Откройте Talers на телефоне и выберите, что делать.")
        ),
        button("main", T("Проверить ещё раз"), reload),
      ]
    : [
        el(
          "p",
          {},
          T(
            "Файл с записями повреждён. Он не удалён, фото тоже на месте. Пока вы не выберете, что делать, новые записи не принимаются."
          )
        ),
        button("main", T("Восстановить из файла копии"), () => native.pickFile()),
        drive()?.account
          ? button("sec", T("Восстановить с Диска"), () => native.driveList())
          : null,
        button("sec", T("Сохранить повреждённый файл"), () => {
          if (!native.saveDamaged()) notify(T("Не получилось прочитать повреждённый файл."));
        }),
        button("sec", T("Начать заново"), () =>
          confirmBox(
            T("Начать с пустыми записями? Повреждённый файл останется на телефоне."),
            () => {
              if (native.dbSetAside()) reload();
              else notify(T("Не получилось отложить повреждённый файл."));
            }
          )
        ),
        button("sec", T("Проверить ещё раз"), reload),
      ];
  document.body.append(
    el("div", { id: "damaged" }, el("h2", {}, T("Данные не читаются")), ...nodes)
  );
}
