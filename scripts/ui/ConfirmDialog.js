import { html } from '../../libs/react.js';
import { t } from '../i18n/index.js';
import { useUI } from './uiStore.js';
import { Modal } from './Modal.js';
import { Button } from './Button.js';

/** Renders the request made with `confirm({...})`. */
export function ConfirmDialog() {
  const req = useUI((s) => s.confirmReq);
  const done = (ok) => {
    req?.resolve(ok);
    useUI.setState({ confirmReq: null });
  };
  return html`
    <${Modal} open=${!!req} onClose=${() => done(false)} size="sm" hideClose title=${req?.title}>
      ${req?.message && html`<p className="confirm__message">${req.message}</p>`}
      <div className="dialog-actions">
        <${Button} variant="ghost" onClick=${() => done(false)}>${req?.cancelLabel ?? t('common.cancel')}</${Button}>
        <${Button} variant=${req?.danger ? 'danger' : 'primary'} onClick=${() => done(true)} data-autofocus>
          ${req?.confirmLabel ?? t('common.confirm')}
        </${Button}>
      </div>
    </${Modal}>
  `;
}
