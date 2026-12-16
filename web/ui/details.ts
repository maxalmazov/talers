import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { native, uid } from "../core/util";
import { S, db } from "../core/model";
import { clearable, closePop, confirmBox, el, popup, toast } from "./dom";

provide({
  get searchText() {
    return searchText;
  },
});

/* Tags, the longer description and photos of a record (receipts and the like). */
export const tagList = () => (db.tags || []).filter(t => !t.gone);
export const tagNames = x =>
  (x.tags || [])
    .map(id => (db.tags || []).find(t => t.id === id))
    .filter(t => t && !t.gone)
    .map(t => t.name);
/* everything a text search looks at */
export const searchText = x =>
  [x.note, x.desc, ...tagNames(x)].filter(Boolean).join(" ").toLowerCase();
export function mergeTags(list) {
  if (!list || !list.length) return;
  const by = new Map((db.tags || []).map(t => [t.id, t]));
  for (const t of list) if (!by.has(t.id)) by.set(t.id, { ...t });
  db.tags = [...by.values()];
}
export function removeTag(id) {
  const t = db.tags.find(x => x.id === id);
  t.gone = true;
  for (const x of db.tx)
    if (x.tags) {
      x.tags = x.tags.filter(i => i !== id);
      if (!x.tags.length) delete x.tags;
    }
  S.form.tags = (S.form.tags || []).filter(i => i !== id);
  late.save();
}
export function tagSheet(f) {
  const input = el("input", { placeholder: T("Новый тег"), maxLength: 40, autocomplete: "off" }),
    box = el("div");
  const add = () => {
    const name = input.value.trim().replace(/^#/, "");
    if (!name) return;
    let t = tagList().find(t => t.name.toLowerCase() === name.toLowerCase());
    if (!t) {
      t = { id: uid(), name };
      (db.tags ??= []).push(t);
      late.save();
    }
    if (!f.tags.includes(t.id)) f.tags.push(t.id);
    input.value = "";
    paint();
  };
  const paint = () =>
    box.replaceChildren(
      ...tagList().map(t =>
        el(
          "div",
          { class: "tag-row" },
          el(
            "button",
            {
              type: "button",
              class: "pill" + (f.tags.includes(t.id) ? " on" : ""),
              onclick: () => {
                f.tags = f.tags.includes(t.id) ? f.tags.filter(i => i !== t.id) : [...f.tags, t.id];
                paint();
              },
            },
            "#" + t.name
          ),
          el(
            "button",
            {
              type: "button",
              class: "tag-del",
              ariaLabel: T("Удалить"),
              onclick: () =>
                confirmBox(T("Удалить тег из всех записей?") + " #" + t.name, () => {
                  removeTag(t.id);
                  late.draw();
                }),
            },
            "✕"
          )
        )
      )
    );
  input.onkeydown = e => {
    if (e.key === "Enter") add();
  };
  paint();
  popup(
    el("h2", {}, T("Теги")),
    box,
    el(
      "div",
      { class: "input-row" },
      input,
      el(
        "button",
        { type: "button", class: "sq add-tag", ariaLabel: T("Добавить"), onclick: add },
        "＋"
      )
    ),
    el(
      "button",
      {
        type: "button",
        class: "main",
        onclick: () => {
          add();
          closePop();
          late.draw();
        },
      },
      T("Готово")
    )
  );
}
/* photos are files on the phone; the record keeps their names */
export let photoTarget = null;
export const photoSrc = name => (native && native.photo ? native.photo(name) : "");
export function takePhoto(f, source) {
  closePop();
  photoTarget = f;
  native.addPhoto(source);
}
window.onPhoto = name => {
  const f = photoTarget;
  photoTarget = null;
  if (!name) return toast(T("Не получилось добавить фото"));
  if (f && f === S.form && S.tab === "add") {
    f.photos.push(name);
    late.draw();
  }
};
export function viewPhoto(f, name) {
  popup(
    el("img", { class: "photo-full", src: photoSrc(name), alt: T("Фото") }),
    el(
      "div",
      { class: "two" },
      el(
        "button",
        {
          type: "button",
          class: "sec out",
          onclick: () => {
            closePop();
            f.photos = f.photos.filter(n => n !== name);
            late.draw();
          },
        },
        T("Убрать фото")
      ),
      el("button", { type: "button", class: "main", onclick: closePop }, T("Закрыть"))
    )
  );
}
/* the description with the tag and photo buttons beside it; what was chosen is listed below */
export function descField(f) {
  const area = el("textarea", { placeholder: T("Описание"), maxLength: 2000 });
  area.value = f.desc;
  area.oninput = () => (f.desc = area.value);
  const camera =
    native && native.addPhoto
      ? el(
          "button",
          {
            type: "button",
            class: "add-photo",
            onclick: () =>
              popup(
                el(
                  "button",
                  { type: "button", class: "main", onclick: () => takePhoto(f, "camera") },
                  "📷 " + T("Сделать фото")
                ),
                el(
                  "button",
                  { type: "button", class: "sec", onclick: () => takePhoto(f, "gallery") },
                  "🖼 " + T("Выбрать из галереи")
                )
              ),
          },
          "📷 " + T("Фото")
        )
      : null;
  const names = tagNames(f);
  return el(
    "div",
    {},
    el(
      "div",
      { class: "desc-row" },
      clearable(area, () => (f.desc = "")),
      el(
        "div",
        { class: "side" },
        el(
          "button",
          { type: "button", class: "add-tag-btn", onclick: () => tagSheet(f) },
          "＋ " + T("Тег")
        ),
        camera
      )
    ),
    names.length
      ? el(
          "div",
          { class: "tags" },
          ...names.map(n =>
            el("button", { type: "button", class: "pill on", onclick: () => tagSheet(f) }, "#" + n)
          )
        )
      : null,
    f.photos.length
      ? el(
          "div",
          { class: "thumbs" },
          ...f.photos.map(n =>
            el(
              "button",
              { type: "button", onclick: () => viewPhoto(f, n) },
              el("img", { src: photoSrc(n), alt: T("Фото") })
            )
          )
        )
      : null
  );
}
Object.assign(DICT, {
  Тег: ["Tag", "Тэг"],
  Теги: ["Tags", "Тэгі"],
  "Новый тег": ["New tag", "Новы тэг"],
  "Удалить тег из всех записей?": [
    "Delete the tag from all records?",
    "Выдаліць тэг з усіх запісаў?",
  ],
  Описание: ["Description", "Апісанне"],
  "Описание, теги и фото": ["Description, tags and photos", "Апісанне, тэгі і фота"],
  Продолжить: ["Continue", "Працягнуць"],
  Фото: ["Photo", "Фота"],
  "Сделать фото": ["Take a photo", "Зрабіць фота"],
  "Выбрать из галереи": ["Choose from the gallery", "Выбраць з галерэі"],
  "Убрать фото": ["Remove photo", "Прыбраць фота"],
  Закрыть: ["Close", "Закрыць"],
  "Не получилось добавить фото": ["Could not add the photo", "Не атрымалася дадаць фота"],
});
