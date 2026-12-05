import { Injectable } from '@angular/core';
import {
  ActionKey,
  actionExplanation,
  ActionExplanation,
} from '../config/action-explanations';

export type ConfirmationTone = 'primary' | 'danger' | 'warning';

export interface ConfirmationOptions {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: ConfirmationTone;
  /** أيقونة رأس المودال (تتجاوز الافتراضي حسب النبرة) */
  icon?: string;
  /** الحالة قبل الإجراء */
  statusBefore?: string;
  /** الحالة بعد الإجراء */
  statusAfter?: string;
  /** هل الإجراء قابل للتراجع؟ */
  reversible?: boolean;
  /** الإجراء البديل إذا لم يكن المستخدم راغبًا في تنفيذ الإجراء */
  alternative?: string;
  /** نص التحذير (يتجاوز الافتراضي) */
  warningText?: string;
}

@Injectable({ providedIn: 'root' })
export class ConfirmationService {
  private activeClose: ((result: boolean) => void) | null = null;

  /**
   * مودال تأكيد مبني على ملف الإعدادات المركزي (action-explanations.ts).
   * تأخذ اسم الإجراء وحقولًا إضافية (مثل اسم العنصر) إن رغبت.
   */
  confirmAction(
    key: ActionKey,
    overrides: ConfirmationOptions & { targetName?: string; label?: string } = {}
  ): Promise<boolean> {
    const base = actionExplanation(key);
    const target = overrides.targetName
      ? ` ${overrides.label ? overrides.label + ' ' : ''}"${overrides.targetName}"`
      : '';
    // علامة الاستفهام تُضاف مرة واحدة فقط: بعض الرسائل تنتهي بنقطة أو بعلامة
    // استفهام أصلًا، وكان ذلك يُنتج «…في أي وقت.؟» أو «…؟؟».
    const baseMessage = `${base.message}${target}`.trim();
    const message = /[؟?!]$/.test(baseMessage)
      ? baseMessage
      : /[.]$/.test(baseMessage)
        ? `${baseMessage.slice(0, -1)}؟`
        : `${baseMessage}؟`;

    return this.confirm(message, {
      title: base.title,
      confirmText: base.confirmText,
      cancelText: base.cancelText,
      tone: base.tone,
      icon: base.icon,
      statusBefore: base.statusBefore,
      statusAfter: base.statusAfter,
      reversible: base.reversible,
      alternative: base.alternative,
      warningText: base.undoWarning || '',
      ...overrides,
    });
  }

  /**
   * يبني نص المودال من ملف الإعدادات (دون فتح المودال) — للتوستات.
   */
  static describeAction(key: ActionKey): ActionExplanation {
    return actionExplanation(key);
  }

  confirm(
    message: string,
    options: ConfirmationOptions = {}
  ): Promise<boolean> {
    if (typeof document === 'undefined') {
      return Promise.resolve(false);
    }

    this.closeActive();

    return new Promise<boolean>((resolve) => {
      const previousActiveElement = document.activeElement as HTMLElement | null;
      const titleId = `app-confirm-title-${Date.now()}`;
      const messageId = `app-confirm-message-${Date.now()}`;
      const tone = options.tone || 'primary';
      const title = options.title || 'تأكيد الإجراء';
      const confirmText = options.confirmText || 'تأكيد';
      const cancelText = options.cancelText || 'إلغاء';

      /* أيقونة الرأس: مخصّصة للإجراء، وإلا فافتراضية حسب النبرة. */
      const iconClass =
        options.icon ||
        (tone === 'primary'
          ? 'fa-solid fa-circle-question'
          : 'fa-solid fa-triangle-exclamation');

      const overlay = document.createElement('div');
      overlay.className = 'app-confirm-overlay';
      overlay.setAttribute('role', 'presentation');

      const dialog = document.createElement('section');
      dialog.className = `app-confirm-dialog app-confirm-dialog--${tone}`;
      dialog.setAttribute('role', 'alertdialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', titleId);
      dialog.setAttribute('aria-describedby', messageId);

      const icon = document.createElement('div');
      icon.className = 'app-confirm-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = `<i class="${iconClass}"></i>`;

      const titleElement = document.createElement('h2');
      titleElement.className = 'app-confirm-title';
      titleElement.id = titleId;
      titleElement.textContent = title;

      const messageElement = document.createElement('p');
      messageElement.className = 'app-confirm-message';
      messageElement.id = messageId;
      messageElement.textContent = message;

      const actions = document.createElement('div');
      actions.className = 'app-confirm-actions';

      // ترتيب المحتوى: أيقونة، عنوان، رسالة، الحالة قبل/بعد، تحذير، بديل، أزرار
      dialog.appendChild(icon);
      dialog.appendChild(titleElement);
      dialog.appendChild(messageElement);

      // ── الحالة قبل وبعد ──
      const statusBefore = options.statusBefore || '';
      const statusAfter = options.statusAfter || '';
      if (statusBefore || statusAfter) {
        const flow = document.createElement('div');
        flow.className = 'confirm-status-flow';

        const before = document.createElement('span');
        before.className = 'confirm-status-chip confirm-status-chip--before';
        before.innerHTML =
          '<i class="fa-solid fa-circle-dot" aria-hidden="true"></i>' +
          '<span class="confirm-status-label">قبل:</span>' +
          '<span class="confirm-status-value"></span>';
        before.querySelector('.confirm-status-value')!.textContent =
          statusBefore || '—';

        const arrow = document.createElement('i');
        arrow.className = 'fa-solid fa-arrow-left confirm-status-arrow';
        arrow.setAttribute('aria-hidden', 'true');

        const after = document.createElement('span');
        after.className = 'confirm-status-chip confirm-status-chip--after';
        after.innerHTML =
          '<i class="fa-solid fa-circle-check" aria-hidden="true"></i>' +
          '<span class="confirm-status-label">بعد:</span>' +
          '<span class="confirm-status-value"></span>';
        after.querySelector('.confirm-status-value')!.textContent =
          statusAfter || '—';

        flow.appendChild(before);
        flow.appendChild(arrow);
        flow.appendChild(after);
        dialog.appendChild(flow);
      }

      // ── التحذير (إذا لم يكن قابلًا للتراجع) ──
      const warningText = options.warningText ?? '';
      if (warningText) {
        const warning = document.createElement('div');
        warning.className = 'app-confirm-warning';
        warning.innerHTML =
          '<i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>';
        const warningSpan = document.createElement('span');
        warningSpan.textContent = warningText;
        warning.appendChild(warningSpan);
        dialog.appendChild(warning);
      }

      // ── البديل ──
      const alternative = options.alternative || '';
      if (alternative) {
        const alt = document.createElement('div');
        alt.className = 'app-confirm-alternative';
        alt.innerHTML =
          '<i class="fa-solid fa-circle-info" aria-hidden="true"></i>';
        const altSpan = document.createElement('span');
        altSpan.textContent = alternative;
        alt.appendChild(altSpan);
        dialog.appendChild(alt);
      }

      const cancelButton = document.createElement('button');
      cancelButton.type = 'button';
      cancelButton.className = 'app-confirm-button app-confirm-button--cancel';
      cancelButton.textContent = cancelText;

      const confirmButton = document.createElement('button');
      confirmButton.type = 'button';
      confirmButton.className = `app-confirm-button app-confirm-button--confirm app-confirm-button--${tone}`;
      confirmButton.textContent = confirmText;

      actions.appendChild(cancelButton);
      actions.appendChild(confirmButton);
      dialog.appendChild(actions);
      overlay.appendChild(dialog);
      document.body.appendChild(overlay);
      document.body.classList.add('app-confirm-open');

      let settled = false;
      const close = (result: boolean): void => {
        if (settled) return;
        settled = true;

        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        document.body.classList.remove('app-confirm-open');
        if (this.activeClose === close) {
          this.activeClose = null;
        }
        previousActiveElement?.focus?.();
        resolve(result);
      };

      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close(false);
        }
      };

      this.activeClose = close;
      cancelButton.addEventListener('click', () => close(false));
      confirmButton.addEventListener('click', () => close(true));
      overlay.addEventListener('click', (event: MouseEvent) => {
        if (event.target === overlay) close(false);
      });
      document.addEventListener('keydown', onKeyDown);

      const showDialog = (): void => {
        overlay.classList.add('is-visible');
        confirmButton.focus();
      };

      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(showDialog);
      } else {
        window.setTimeout(showDialog, 0);
      }
    });
  }

  private closeActive(): void {
    this.activeClose?.(false);
  }
}
