/**
 * MobileRPCController.plugin.js
 * Revenge plugin: multi-profile Rich Presence controller with reason prompt
 * - keeps your custom status untouched
 * - clear presence button to only clear activity
 *
 * Install: copy this file, host or paste into Revenge plugin installer.
 *
 * If it doesn't set presence: open Revenge dev console, enable plugin, copy console logs and paste here so I can adapt.
 */

const PLUGIN_NAME = "MobileRPCController";
const STORAGE_KEY = `${PLUGIN_NAME}:profiles_v1`;

const DEFAULT_PROFILES = [
  { id: 'chat_vlada', title: 'Chatting with Vlada 🩷', details: 'Chatting', state: 'Talking', img: '' }
];

function saveProfiles(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch(e){ console.warn(e) }
}
function loadProfiles() {
  try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : DEFAULT_PROFILES.slice(); }
  catch(e){ console.warn(e); return DEFAULT_PROFILES.slice(); }
}

function uid(prefix='p') { return prefix + '_' + Date.now().toString(36) + '_' + Math.floor(Math.random()*1000); }

// Try to find presence setter function used by different clients/mods
function findPresenceSetter() {
  // 1) Common BdApi / Vendetta-like exports
  try {
    if (typeof BdApi !== 'undefined' && BdApi.findModuleByProps) {
      const mm = BdApi.findModuleByProps('setActivity', 'setPresence', 'updatePresence');
      if (mm) {
        if (typeof mm.setActivity === 'function') return {fn: mm.setActivity.bind(mm), name: 'BdApi.setActivity'};
        if (typeof mm.setPresence === 'function') return {fn: (d)=>mm.setPresence({activities: [d]}), name: 'BdApi.setPresence'};
        if (typeof mm.updatePresence === 'function') return {fn: mm.updatePresence.bind(mm), name: 'BdApi.updatePresence'};
      }
    }
  } catch(e){ console.warn(e) }

  // 2) DiscordNative (some clients expose this)
  try {
    if (window && window.DiscordNative && typeof window.DiscordNative.setActivity === 'function') {
      return {fn: window.DiscordNative.setActivity.bind(window.DiscordNative), name: 'DiscordNative.setActivity'};
    }
  } catch(e){}

  // 3) brute-force scan of global objects for common function names
  try {
    const candidates = ['setActivity','setPresence','updateActivity','updatePresence','set_activity','set_presence'];
    for (const key of Object.keys(window)) {
      try {
        const obj = window[key];
        if (!obj || typeof obj !== 'object') continue;
        for (const c of candidates) {
          if (typeof obj[c] === 'function') {
            // wrap to normalize signature
            const fn = (data) => {
              try { return obj[c](data); } catch(er) { return obj[c].call(obj, data); }
            };
            return {fn, name: `global.${key}.${c}`};
          }
        }
      } catch(e){ /*ignore*/ }
    }
  } catch(e){ console.warn(e) }

  // not found
  return null;
}

function buildActivity(profile, reason) {
  // reason appended to state (so user thinks a moment)
  const state = profile.state ? `${profile.state}${reason ? ' — ' + reason : ''}` : (reason || '');
  const activity = {
    name: profile.details || profile.title || 'Active',
    type: 0,
    details: profile.details || profile.title,
    state: state || undefined,
    timestamps: undefined,
    assets: {}
  };
  if (profile.img) {
    activity.assets.large_image = profile.img;
    activity.assets.large_text = profile.title || profile.details;
  }
  return activity;
}

/* Main plugin class expected by many mobile plugin loaders */
module.exports = class MobileRPCController {
  constructor() {
    this.profiles = loadProfiles();
    this.presenceSetterMeta = null; // {fn, name}
    this.panel = null;
  }

  start() {
    console.log(`[${PLUGIN_NAME}] starting`);
    this.presenceSetterMeta = findPresenceSetter();
    if (!this.presenceSetterMeta) {
      console.warn(`[${PLUGIN_NAME}] presence setter not found. Open console and paste logs for a patch.`);
    } else {
      console.log(`[${PLUGIN_NAME}] presence setter found: ${this.presenceSetterMeta.name}`);
    }
    this.injectSettingsPanel();
  }

  stop() {
    console.log(`[${PLUGIN_NAME}] stopping`);
    this.removeSettingsPanel();
  }

  getName() { return PLUGIN_NAME; }
  getVersion() { return "1.1.0"; }
  getAuthor() { return "yours"; }
  getDescription() { return "Multi-profile Rich Presence controller with reason prompt. Keeps your custom status untouched. Clear presence without removing custom status."; }

  /* create settings UI (returns DOM or uses BdApi getSettingsPanel) */
  injectSettingsPanel() {
    try {
      if (typeof BdApi !== 'undefined' && BdApi.showToast && BdApi.UI) {
        // If environment supports getSettingsPanel pattern, register it by exposing getSettingsPanel
        if (!this.getSettingsPanel.bind) {
          // no-op
        }
        // many loaders call getSettingsPanel automatically; but we also inject a quick-floating button for accessibility
      }

      // create floating settings button so plugin is usable even if integration differs
      if (document.getElementById(`${PLUGIN_NAME}-root`)) return;
      const root = document.createElement('div');
      root.id = `${PLUGIN_NAME}-root`;
      root.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:999999;';
      const btn = document.createElement('button');
      btn.textContent = 'RPC Profiles';
      btn.style.cssText = 'background:#5865F2;color:#fff;border-radius:8px;padding:8px 10px;border:none;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,0.2)';
      btn.onclick = ()=> this.openPanel();
      root.appendChild(btn);
      document.body.appendChild(root);
    } catch(e) {
      console.warn(e);
    }
  }

  removeSettingsPanel() {
    const r = document.getElementById(`${PLUGIN_NAME}-root`);
    if (r) r.remove();
    const p = document.getElementById(`${PLUGIN_NAME}-panel`);
    if (p) p.remove();
  }

  openPanel() {
    // if already open, focus
    if (document.getElementById(`${PLUGIN_NAME}-panel`)) return;
    const panel = document.createElement('div');
    panel.id = `${PLUGIN_NAME}-panel`;
    panel.style.cssText = `
      position:fixed;right:12px;bottom:60px;z-index:1000000;
      width:320px;max-width:90vw;background:linear-gradient(180deg, rgba(30,30,30,0.98), rgba(20,20,20,0.96));
      color:#fff;border-radius:12px;padding:12px;font-family:system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue";
      box-shadow:0 10px 40px rgba(0,0,0,0.6);
    `;

    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <strong>RPC Profiles</strong>
        <div style="font-size:12px;color:#bbb">${this.presenceSetterMeta ? 'detected' : 'not detected'}</div>
      </div>
      <div id="${PLUGIN_NAME}-list" style="display:flex;flex-direction:column;gap:8px;max-height:260px;overflow:auto;padding-right:6px"></div>
      <div style="display:flex;gap:8px;margin-top:10px">
        <button id="${PLUGIN_NAME}-add" style="flex:1;padding:8px;border-radius:8px;background:#2F3136;border:none;color:#fff">Add</button>
        <button id="${PLUGIN_NAME}-clear" style="flex:1;padding:8px;border-radius:8px;background:#202225;border:none;color:#fff">Clear Presence</button>
      </div>
      <div style="margin-top:10px;font-size:12px;color:#aaa">This updates Rich Presence only and will not remove your custom status.</div>
    `;

    document.body.appendChild(panel);
    document.getElementById(`${PLUGIN_NAME}-add`).onclick = ()=> this.showAddDialog();
    document.getElementById(`${PLUGIN_NAME}-clear`).onclick = ()=> this.clearPresence();

    this.renderList();
  }

  renderList() {
    const listEl = document.getElementById(`${PLUGIN_NAME}-list`);
    if (!listEl) return;
    listEl.innerHTML = '';
    (this.profiles || []).forEach(p => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px;border-radius:8px;background:rgba(255,255,255,0.02)';
      row.innerHTML = `
        <div style="flex:1">
          <div style="font-weight:600">${escapeHtml(p.title || p.id)}</div>
          <div style="font-size:12px;color:#bbb">${escapeHtml((p.details || '') + (p.state ? ' · ' + p.state : ''))}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="rpc-set" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#43B581;color:#fff">Set</button>
          <button class="rpc-edit" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#5865F2;color:#fff">Edit</button>
          <button class="rpc-del" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#ED4245;color:#fff">Del</button>
        </div>
      `;
      listEl.appendChild(row);
    });

    [...listEl.querySelectorAll('.rpc-set')].forEach(btn=>{
      btn.onclick = ()=> {
        const id = btn.getAttribute('data-id');
        const profile = this.profiles.find(x=>x.id===id);
        if (!profile) return;
        this.promptReasonAndApply(profile);
      };
    });

    [...listEl.querySelectorAll('.rpc-edit')].forEach(btn=>{
      btn.onclick = ()=> {
        const id = btn.getAttribute('data-id');
        const profile = this.profiles.find(x=>x.id===id);
        if (!profile) return;
        this.showEditDialog(profile);
      };
    });

    [...listEl.querySelectorAll('.rpc-del')].forEach(btn=>{
      btn.onclick = ()=> {
        const id = btn.getAttribute('data-id');
        this.profiles = this.profiles.filter(x=>x.id!==id);
        saveProfiles(this.profiles);
        this.renderList();
      };
    });
  }

  showAddDialog() {
    const title = prompt('Profile title (e.g. Chatting with Vlada 🩷):', 'Chatting with Vlada 🩷') || 'New Profile';
    const details = prompt('Details (displayed as "details"):', title) || title;
    const state = prompt('State (shown under details):', 'Talking') || '';
    const img = prompt('Large image key (optional, asset name from Discord App images):', '') || '';
    const id = uid();
    const profile = { id, title, details, state, img };
    this.profiles.push(profile);
    saveProfiles(this.profiles);
    this.renderList();
  }

  showEditDialog(profile) {
    const title = prompt('Profile title:', profile.title) || profile.title;
    const details = prompt('Details:', profile.details) || profile.details;
    const state = prompt('State:', profile.state) || profile.state;
    const img = prompt('Large image key (optional):', profile.img || '') || profile.img;
    profile.title = title; profile.details = details; profile.state = state; profile.img = img;
    saveProfiles(this.profiles);
    this.renderList();
  }

  promptReasonAndApply(profile) {
    // custom modal for nicer UX rather than blocking prompt
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:1000001';
    modal.innerHTML = `
      <div style="width:92%;max-width:420px;background:#101114;border-radius:10px;padding:14px;color:#fff">
        <div style="font-weight:700;margin-bottom:6px">Set "${escapeHtml(profile.title)}"</div>
        <div style="font-size:13px;color:#bbb;margin-bottom:10px">Optional reason to append to state (e.g. "just finished work")</div>
        <input id="${PLUGIN_NAME}-reason-input" placeholder="Type a reason (optional)" style="width:100%;padding:10px;border-radius:8px;border:1px solid #232427;background:#0f1112;color:#fff;margin-bottom:10px" />
        <div style="display:flex;gap:8px">
          <button id="${PLUGIN_NAME}-reason-ok" style="flex:1;padding:10px;border-radius:8px;border:none;background:#43B581;color:#fff">Set</button>
          <button id="${PLUGIN_NAME}-reason-cancel" style="flex:1;padding:10px;border-radius:8px;border:none;background:#ED4245;color:#fff">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const input = modal.querySelector(`#${PLUGIN_NAME}-reason-input`);
    input.focus();
    modal.querySelector(`#${PLUGIN_NAME}-reason-cancel`).onclick = ()=> modal.remove();
    modal.querySelector(`#${PLUGIN_NAME}-reason-ok`).onclick = ()=>{
      const reason = input.value.trim();
      modal.remove();
      this.applyProfile(profile, reason);
    };
  }

  applyProfile(profile, reason) {
    if (!this.presenceSetterMeta) {
      // try again to find
      this.presenceSetterMeta = findPresenceSetter();
      if (!this.presenceSetterMeta) {
        alert('Presence setter not found. Open console and paste logs for a patch.');
        return;
      }
    }
    const activity = buildActivity(profile, reason);
    try {
      const fn = this.presenceSetterMeta.fn;
      // Some setters expect null to clear; some expect object. We handle setting object.
      fn(activity);
      console.log(`[${PLUGIN_NAME}] applied presence via ${this.presenceSetterMeta.name}`, activity);
      // quick feedback toast if BdApi available
      if (typeof BdApi !== 'undefined' && BdApi.showToast) BdApi.showToast(`Presence set: ${profile.title}`, {type:'success'});
      else alert(`Presence set: ${profile.title}`);
    } catch (e) {
      console.error(`[${PLUGIN_NAME}] failed to apply presence:`, e);
      alert('Failed to set presence — check console for errors.');
    }
  }

  clearPresence() {
    if (!this.presenceSetterMeta) {
      this.presenceSetterMeta = findPresenceSetter();
      if (!this.presenceSetterMeta) {
        alert('Presence setter not found. Open console and paste logs for a patch.');
        return;
      }
    }
    try {
      // try multiple clear methods
      try { this.presenceSetterMeta.fn(null); } catch(e) {}
      try { this.presenceSetterMeta.fn({}); } catch(e) {}
      // fallback: set minimal activity with undefined fields
      try { this.presenceSetterMeta.fn({ name: '', details: undefined, state: undefined, assets:{} }); } catch(e) {}
      if (typeof BdApi !== 'undefined' && BdApi.showToast) BdApi.showToast(`Rich Presence cleared`, {type:'info'});
      else alert('Rich Presence cleared');
      console.log(`[${PLUGIN_NAME}] presence cleared`);
    } catch (e) {
      console.error(e);
      alert('Failed to clear presence; check console.');
    }
  }

  // many plugin loaders call this to render settings; include it for integration
  getSettingsPanel() {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'color:#fff;padding:8px;font-family:system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue"';
    wrapper.innerHTML = `
      <h3 style="margin:0 0 8px 0">MobileRPCController</h3>
      <div style="margin-bottom:8px;color:#bbb">Profiles let you quickly apply Rich Presence without touching your custom status.</div>
      <div id="${PLUGIN_NAME}-settings-list"></div>
      <div style="margin-top:8px;display:flex;gap:8px">
        <button id="${PLUGIN_NAME}-settings-add" style="padding:8px;background:#5865F2;border:none;color:#fff;border-radius:8px">Add</button>
        <button id="${PLUGIN_NAME}-settings-clear" style="padding:8px;background:#202225;border:none;color:#fff;border-radius:8px">Clear Presence</button>
      </div>
    `;
    setTimeout(()=> {
      wrapper.querySelector('#'+PLUGIN_NAME+'-settings-add').onclick = ()=> this.showAddDialog();
      wrapper.querySelector('#'+PLUGIN_NAME+'-settings-clear').onclick = ()=> this.clearPresence();
      // render list area using same renderer
      const listArea = wrapper.querySelector(`#${PLUGIN_NAME}-settings-list`);
      const render = ()=> {
        listArea.innerHTML = '';
        (this.profiles||[]).forEach(p=>{
          const el = document.createElement('div');
          el.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px;border-radius:6px;background:rgba(255,255,255,0.02);margin-bottom:6px';
          el.innerHTML = `<div style="flex:1"><div style="font-weight:600">${escapeHtml(p.title)}</div><div style="font-size:12px;color:#bbb">${escapeHtml(p.details||'')}${p.state ? ' · '+escapeHtml(p.state) : ''}</div></div>
            <div style="display:flex;gap:6px">
              <button class="set" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#43B581;color:#fff">Set</button>
              <button class="edit" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#5865F2;color:#fff">Edit</button>
              <button class="del" data-id="${p.id}" style="padding:6px;border-radius:6px;border:none;background:#ED4245;color:#fff">Del</button>
            </div>`;
          listArea.appendChild(el);
        });
        [...listArea.querySelectorAll('button.set')].forEach(b=>b.onclick=()=>this.promptReasonAndApply(this.profiles.find(x=>x.id===b.dataset.id)));
        [...listArea.querySelectorAll('button.edit')].forEach(b=>b.onclick=()=>this.showEditDialog(this.profiles.find(x=>x.id===b.dataset.id)));
        [...listArea.querySelectorAll('button.del')].forEach(b=>{b.onclick=()=>{this.profiles=this.profiles.filter(x=>x.id!==b.dataset.id); saveProfiles(this.profiles); render();}});
      };
      render();
    }, 50);
    return wrapper;
  }
};

/* small helpers */
function escapeHtml(s) {
  if (!s) return '';
  return String(s).replace(/[&<>"'`]/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'})[m]);
}