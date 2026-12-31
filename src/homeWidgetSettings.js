import { HOME_WIDGET_DEFS, getHomeWidgetConfig, saveHomeWidgetConfig } from './home.js';
import { getHomeShortcuts, readNavigationPreferences } from './navigation.js';
import { bindSortableList, moveIdByDirection, reorderIdList } from './dragReorder.js';
import { state } from './state.js';
import { esc, toast, confirmDialog } from './util.js';
import { iconSvg } from './icons.js';
import { resetHomeWidgetConfigInCloud, syncHomeWidgetConfigToCloud } from './uiPreferencesSync.js';

function render(root, config) {
  const shortcutCount = getHomeShortcuts(readNavigationPreferences(state.uid)).length;
  const visibleCount = config.order.filter(id => HOME_WIDGET_DEFS.some(w => w.id === id) && !config.hidden.has(id)).length;
  root.innerHTML = `
    <div class="space-y-3">
      <p class="tm-helper">เลือกเปิด/ปิด และลากสลับลำดับการ์ดบนหน้าแรก (แสดง ${visibleCount}/${HOME_WIDGET_DEFS.length} ส่วน)</p>
      <div class="nav-pref-list" data-hw-list="1">
        ${config.order.map((id, index) => {
          const widget = HOME_WIDGET_DEFS.find(item => item.id === id);
          if (!widget) return '';
          const hidden = config.hidden.has(id);
          const subNote = id === 'shortcuts'
            ? `<span class="block text-[11px] font-normal text-slate-500">${shortcutCount ? `ปักหมุดไว้ ${shortcutCount} รายการ` : 'ยังไม่ได้เลือกทางลัด · เลือกได้ที่ส่วน ทางลัดบนหน้าหลัก ด้านล่าง'}</span>`
            : '';
          return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}" data-widget-row="${esc(id)}" data-drag-list="home-widgets">
            <div class="flex items-center gap-1.5 min-w-0 flex-1">
              <span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" data-widget-drag="${esc(id)}" draggable="true" title="ลากเพื่อสลับลำดับ" aria-label="ลาก ${esc(widget.label)} เพื่อสลับลำดับ">${iconSvg('drag', { size: 15 })}</span>
              <label class="nav-pref-label flex-1 cursor-pointer"><input type="checkbox" data-widget-visible="${esc(id)}" ${hidden ? '' : 'checked'}><span class="min-w-0">${esc(widget.label)}${subNote}</span></label>
            </div>
            <div class="nav-pref-actions">
              <button type="button" class="nav-pref-move" data-widget-move="${esc(id)}" data-direction="-1" aria-label="ย้าย ${esc(widget.label)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
              <button type="button" class="nav-pref-move" data-widget-move="${esc(id)}" data-direction="1" aria-label="ย้าย ${esc(widget.label)} ลง" ${index === config.order.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
      <div class="flex justify-end">
        <button type="button" id="st-home-widgets-reset" class="btn btn-danger-soft btn-sm min-h-[44px]">${iconSvg('cycle', { size: 14 })} รีเซ็ตส่วนประกอบหน้าแรก</button>
      </div>
    </div>`;
}

export function mountHomeWidgetSettings(root) {
  if (!root) return;
  let config = getHomeWidgetConfig();

  const persist = (message, { isReset = false } = {}) => {
    const active = document.activeElement;
    const focusTarget = active?.matches?.('[data-widget-visible]')
      ? `[data-widget-visible="${active.dataset.widgetVisible}"]`
      : active?.matches?.('[data-widget-move]')
        ? `[data-widget-move="${active.dataset.widgetMove}"][data-direction="${active.dataset.direction}"]`
        : active?.id === 'st-home-widgets-reset' ? '#st-home-widgets-reset' : null;
    if (!saveHomeWidgetConfig(config)) {
      toast('บันทึกการตั้งค่าหน้าแรกไม่สำเร็จ โปรดตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์', 'err');
      return;
    }
    config = getHomeWidgetConfig();
    render(root, config);
    window.dispatchEvent(new Event('trackme:settings-summary'));
    if (focusTarget) root.querySelector(focusTarget)?.focus?.({ preventScroll: true });
    if (message) toast(message);
    if (isReset) {
      void resetHomeWidgetConfigInCloud(state.uid, {
        onError: () => toast('รีเซ็ตในเครื่องแล้ว แต่ล้างค่าซิงค์บนคลาวด์ไม่สำเร็จ', 'warn')
      });
    } else {
      void syncHomeWidgetConfigToCloud(state.uid, config, {
        onError: () => toast('บันทึกในเครื่องแล้ว แต่ซิงค์หน้าแรกข้ามอุปกรณ์ไม่สำเร็จ', 'warn')
      });
    }
  };

  const refresh = () => {
    config = getHomeWidgetConfig();
    render(root, config);
    window.dispatchEvent(new Event('trackme:settings-summary'));
  };

  root.addEventListener('change', event => {
    const target = event.target;
    if (target.matches('[data-widget-visible]')) {
      const id = target.dataset.widgetVisible;
      config.hidden = target.checked
        ? new Set([...config.hidden].filter(item => item !== id))
        : new Set([...config.hidden, id]);
      persist('บันทึกการจัดหน้าแรกแล้ว');
    }
  });

  root.addEventListener('click', async event => {
    const move = event.target.closest('[data-widget-move]');
    if (move) {
      const nextOrder = moveIdByDirection(config.order, move.dataset.widgetMove, move.dataset.direction);
      if (!nextOrder) return;
      config.order = nextOrder;
      persist('บันทึกลำดับหน้าแรกแล้ว');
      return;
    }
    if (event.target.closest('#st-home-widgets-reset')) {
      const ok = await confirmDialog({
        title: 'รีเซ็ตส่วนประกอบหน้าแรก?',
        message: 'รีเซ็ตการแสดงผลและลำดับหน้าแรกเป็นค่าเริ่มต้นหรือไม่?',
        confirmText: 'รีเซ็ตหน้าแรก',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok) return;
      config = {
        order: HOME_WIDGET_DEFS.map(item => item.id),
        hidden: new Set(),
        pinnedShortcuts: config.pinnedShortcuts || []
      };
      persist('รีเซ็ตหน้าแรกเป็นค่าเริ่มต้นแล้ว', { isReset: true });
    }
  });

  bindSortableList({
    container: root,
    rowSelector: '[data-widget-row]',
    idAttr: 'data-widget-row',
    listKey: 'home-widgets',
    getLabel: id => HOME_WIDGET_DEFS.find(item => item.id === id)?.label || id,
    onReorder: (fromId, toId) => {
      const nextOrder = reorderIdList(config.order, fromId, toId);
      if (!nextOrder) return;
      config.order = nextOrder;
      persist('บันทึกลำดับหน้าแรกแล้ว');
    }
  });

  window.addEventListener('trackme:auth-change', refresh);
  window.addEventListener('trackme:navigation-change', refresh);
  window.addEventListener('trackme:home-widgets-change', refresh);
  render(root, config);
}
