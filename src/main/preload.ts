import { contextBridge, ipcRenderer } from 'electron';

// Only these channels can be called from the pages. Keeps the renderer sandboxed.
const INVOKE = new Set([
  'state:get', 'static:get', 'settings:patch', 'appearance:preset',
  'guide:toggleStep', 'guide:setAct', 'guide:next', 'guide:prev', 'guide:resetAct', 'guide:resetAll',
  'build:import', 'build:activate', 'build:delete', 'build:rename',
  'quests:toggle', 'quests:reset',
  'client:detect', 'client:browse',
  'window:openSettings', 'window:toggleTree', 'window:hideOverlay', 'window:hideTree',
  'window:setOverlaySize', 'window:setTreeSize', 'window:clickThrough',
  'tree:get',
  'guide:updateXile', 'guide:import', 'guide:export', 'guide:resetBuiltIn', 'guide:addRecorded', 'zones:rename',
  'rec:list', 'rec:openFolder', 'rec:delete', 'rec:newSession', 'note:save', 'note:close',
  'char:switch', 'char:new', 'char:rename', 'char:delete',
  'update:check', 'update:install',
]);
const EVENTS = new Set(['state', 'tree:changed']);

contextBridge.exposeInMainWorld('api', {
  invoke: (channel: string, ...args: unknown[]) => {
    if (!INVOKE.has(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`));
    return ipcRenderer.invoke(channel, ...args);
  },
  on: (channel: string, listener: (payload: unknown) => void) => {
    if (!EVENTS.has(channel)) return;
    ipcRenderer.on(channel, (_event, payload) => listener(payload));
  },
});
