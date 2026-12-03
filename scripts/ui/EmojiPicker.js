import { html, useState } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { cx, haptic } from '../utils/utils.js';
import { t } from '../i18n/index.js';

const CATEGORIES = [
  {
    key: 'projects',
    emojis:
      '📁 🚀 💡 🎯 📌 📝 ✅ 📚 🧠 💼 🛠️ ⚙️ 🔥 ⭐ 🌱 🏆 📈 💰 🎨 🎵 🎮 📷 🎬 ✈️ 🏠 💪 🧘 ❤️ 🌍 🔬 🧪 💻 📱 🧩 🗂️ 📦 🔒 🔑 🎓 🧭',
  },
  {
    key: 'work',
    emojis:
      '📊 📉 🗓️ 📅 ⏰ ⏳ 📎 🖇️ ✏️ 🖊️ 📐 📏 🗃️ 🗄️ 📋 📇 🧾 💳 🏦 🏢 🤝 📣 📢 💬 📧 📨 🖥️ ⌨️ 🖱️ 🔌 🔋 💾 🧮 🛰️ 📡 🔭 🧬 ⚗️ 🔧 🔨',
  },
  {
    key: 'life',
    emojis:
      '🏃 🚴 🏋️ ⚽ 🏀 🎾 🧗 🏊 🍎 🥗 🍳 ☕ 🍷 🎂 🛒 🧺 🧹 🪴 🌸 🌵 🍀 🌙 ☀️ ⚡ 🌊 ❄️ 🔆 🐶 🐱 🦊 🐻 🐼 🦉 🐝 🦋 🐢 🐙 🦄 🎁 🎉',
  },
  {
    key: 'travel',
    emojis: '🗺️ 🧳 🏖️ 🏔️ 🏕️ 🗼 🗽 🏛️ 🌋 🏝️ 🚗 🚕 🚌 🚆 🚢 ⛵ 🛩️ 🚁 🛸 🚲 🛵 ⛽ 🚦 🗿 🎡 🎢 🎪 🌃 🌅 🌄',
  },
  {
    key: 'symbols',
    emojis:
      '⚫ ⚪ ⬛ ⬜ ◼️ ◻️ ▪️ ▫️ 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ❗ ❓ ‼️ ✨ 💫 🌀 ♾️ ✳️ ❇️ 💯 🔺 🔻 🔷 🔶 ➕ ➖ ✖️ ➗ ♻️ ⚠️ 🚫 ✔️ ☑️ 🔘 💠',
  },
];

export function EmojiPicker({ value, onSelect }) {
  const [cat, setCat] = useState(0);
  const [custom, setCustom] = useState('');
  const emojis = CATEGORIES[cat].emojis.split(' ');

  const submit = (ev) => {
    ev.preventDefault();
    const v = [...custom.trim()].slice(0, 2).join('');
    if (v) onSelect(v);
  };

  return html`
    <div className="emoji-picker">
      <div className="emoji-picker__tabs no-scrollbar">
        ${CATEGORIES.map(
          (c, i) => html`
            <button
              key=${c.key}
              type="button"
              onClick=${() => setCat(i)}
              className=${cx('emoji-picker__tab', i === cat && 'is-active')}
            >
              ${i === cat &&
              html`<${motion.span}
                layoutId="emoji-cat"
                className="emoji-picker__tab-bg"
                transition=${{ type: 'spring', stiffness: 600, damping: 40 }}
              />`}
              <span className="emoji-picker__tab-label">${t(`emoji.${c.key}`)}</span>
            </button>
          `,
        )}
      </div>
      <${motion.div} key=${cat} initial=${{ opacity: 0, y: 4 }} animate=${{ opacity: 1, y: 0 }} className="emoji-picker__grid">
        ${emojis.map(
          (e) => html`
            <${motion.button}
              key=${e}
              type="button"
              whileHover=${{ scale: 1.18 }}
              whileTap=${{ scale: 0.8 }}
              onClick=${() => {
                haptic(5);
                onSelect(e);
              }}
              className=${cx('emoji-picker__emoji', value === e && 'is-selected')}
            >
              ${e}
            </${motion.button}>
          `,
        )}
      </${motion.div}>
      <form className="emoji-picker__custom" onSubmit=${submit}>
        <input
          value=${custom}
          onChange=${(e) => setCustom(e.target.value)}
          placeholder=${t('emoji.customPlaceholder')}
          className="emoji-picker__input"
        />
        <button type="submit" className="btn btn--primary btn--sm">${t('emoji.use')}</button>
      </form>
    </div>
  `;
}
