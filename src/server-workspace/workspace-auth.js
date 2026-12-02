/**
 * @module server-workspace/workspace-auth
 * Unified modal authentication flow for Server Workspace (replaces brittle browser prompt/alert).
 */

import { t } from '../i18n.js';

let pendingAuthPromise = null;

/**
 * Show a modal authentication dialog allowing unlimited password retries and 403 device approval handling.
 * @param {import('./workspace-client.js').WorkspaceClient} client
 * @param {object} [options]
 * @param {'password'|'forbidden'|'network'} [options.initialMode='password']
 * @param {string} [options.initialError='']
 * @returns {Promise<boolean>} Resolves true if connected/authenticated, false if user cancelled.
 */
export function showWorkspaceAuthDialog(client, options = {}) {
  const { initialMode = 'password', initialError = '' } = options;

  return new Promise((resolve) => {
    let settled = false;
    let mode = initialMode;

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay visible';
    overlay.style.zIndex = '10020';

    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', t('Server Workspace Login'));
    dialog.style.width = '420px';
    dialog.style.maxWidth = '92vw';

    const header = document.createElement('div');
    header.className = 'dialog-header';

    const titleEl = document.createElement('h2');
    titleEl.className = 'dialog-title';
    titleEl.textContent = t('Server Workspace Login');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dialog-close-btn';
    closeBtn.innerHTML = '✕';
    closeBtn.setAttribute('aria-label', t('Close'));

    header.append(titleEl, closeBtn);

    const body = document.createElement('div');
    body.className = 'dialog-body';
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '12px';

    const descEl = document.createElement('div');
    descEl.style.fontSize = 'var(--font-size-sm)';
    descEl.style.color = 'var(--text-secondary)';

    const errorEl = document.createElement('div');
    errorEl.style.fontSize = 'var(--font-size-sm)';
    errorEl.style.color = 'var(--danger)';
    errorEl.style.background = 'rgba(239, 68, 68, 0.08)';
    errorEl.style.border = '1px solid rgba(239, 68, 68, 0.25)';
    errorEl.style.borderRadius = 'var(--radius-md)';
    errorEl.style.padding = '8px 12px';
    errorEl.style.display = 'none';

    const passwordWrap = document.createElement('div');
    passwordWrap.style.display = 'flex';
    passwordWrap.style.gap = '8px';
    passwordWrap.style.alignItems = 'center';

    const pwdInput = document.createElement('input');
    pwdInput.type = 'password';
    pwdInput.className = 'dialog-input';
    pwdInput.placeholder = t('Enter workspace password...');
    pwdInput.autocomplete = 'current-password';
    pwdInput.style.flex = '1';

    if (localStorage.getItem('mypad_keyboard_enabled') === 'false') {
      pwdInput.setAttribute('inputmode', 'none');
    }

    const togglePwdBtn = document.createElement('button');
    togglePwdBtn.type = 'button';
    togglePwdBtn.className = 'btn';
    togglePwdBtn.style.height = '36px';
    togglePwdBtn.style.padding = '0 10px';
    togglePwdBtn.title = t('Show / Hide Password');
    togglePwdBtn.textContent = '👁️';
    togglePwdBtn.addEventListener('click', () => {
      const showing = pwdInput.type === 'text';
      pwdInput.type = showing ? 'password' : 'text';
      togglePwdBtn.style.opacity = showing ? '1' : '0.6';
      pwdInput.focus();
    });

    passwordWrap.append(pwdInput, togglePwdBtn);

    const clientIdBox = document.createElement('div');
    clientIdBox.style.fontSize = 'var(--font-size-xs)';
    clientIdBox.style.color = 'var(--text-tertiary)';
    clientIdBox.style.background = 'var(--bg-secondary)';
    clientIdBox.style.borderRadius = 'var(--radius-md)';
    clientIdBox.style.padding = '8px 12px';
    clientIdBox.style.display = 'flex';
    clientIdBox.style.alignItems = 'center';
    clientIdBox.style.justifyContent = 'space-between';
    clientIdBox.style.gap = '8px';

    const clientIdText = document.createElement('span');
    clientIdText.style.fontFamily = 'var(--font-mono)';
    clientIdText.style.wordBreak = 'break-all';
    clientIdText.textContent = `${t('Device ID')}: ${client.getClientId()}`;

    const copyIdBtn = document.createElement('button');
    copyIdBtn.type = 'button';
    copyIdBtn.className = 'btn';
    copyIdBtn.style.padding = '2px 8px';
    copyIdBtn.style.fontSize = '12px';
    copyIdBtn.textContent = t('Copy');
    copyIdBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(client.getClientId());
        copyIdBtn.textContent = t('Copied');
        setTimeout(() => { copyIdBtn.textContent = t('Copy'); }, 1500);
      } catch {
        // Ignore clipboard permission errors
      }
    });

    clientIdBox.append(clientIdText, copyIdBtn);

    body.append(descEl, errorEl, passwordWrap, clientIdBox);

    const footer = document.createElement('div');
    footer.className = 'dialog-footer';
    footer.style.justifyContent = 'space-between';

    const changePwdBtn = document.createElement('button');
    changePwdBtn.type = 'button';
    changePwdBtn.className = 'btn btn-ghost';
    changePwdBtn.textContent = t('Change Password');

    const rightActions = document.createElement('div');
    rightActions.style.display = 'flex';
    rightActions.style.gap = '8px';
    rightActions.style.marginLeft = 'auto';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = t('Cancel');

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = t('Connect');

    rightActions.append(cancelBtn, submitBtn);
    footer.append(changePwdBtn, rightActions);

    dialog.append(header, body, footer);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    function finish(result) {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(result);
    }

    function setError(msg) {
      if (msg) {
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
        pwdInput.classList.add('dialog-input--error');
      } else {
        errorEl.style.display = 'none';
        pwdInput.classList.remove('dialog-input--error');
      }
    }

    function applyMode(nextMode, errMsg = '') {
      mode = nextMode;
      setError(errMsg);
      if (mode === 'password') {
        titleEl.textContent = t('Server Workspace Login');
        descEl.textContent = t('Remote access requires a password:');
        passwordWrap.style.display = 'flex';
        changePwdBtn.style.display = 'none';
        submitBtn.textContent = t('Connect');
        requestAnimationFrame(() => {
          pwdInput.focus();
          pwdInput.select();
        });
      } else if (mode === 'forbidden') {
        titleEl.textContent = t('Device Authorization Required');
        descEl.textContent = t('Password verified, but this Device ID is not yet authorized in the server Admin Portal. Please approve it in the Admin Portal and click Retry.');
        passwordWrap.style.display = 'none';
        changePwdBtn.style.display = 'inline-flex';
        submitBtn.textContent = t('Retry');
      } else {
        titleEl.textContent = t('Connection Failed');
        descEl.textContent = t('Cannot connect to the Server Workspace backend. Please check if the server is running.');
        passwordWrap.style.display = client.getPassword() ? 'none' : 'flex';
        changePwdBtn.style.display = client.getPassword() ? 'inline-flex' : 'none';
        submitBtn.textContent = t('Retry');
      }
    }

    async function handleSubmit() {
      if (submitBtn.disabled) return;

      if (mode === 'password' || (!client.getPassword() && passwordWrap.style.display !== 'none')) {
        const entered = pwdInput.value;
        if (!entered) {
          setError(t('Please enter a password.'));
          pwdInput.focus();
          return;
        }
        client.setPassword(entered);
      }

      submitBtn.disabled = true;
      submitBtn.textContent = t('Connecting...');
      setError('');

      try {
        const ok = await client.checkConnection();
        if (ok) {
          finish(true);
          return;
        }
        applyMode('network', t('Cannot connect to Server Workspace.'));
      } catch (e) {
        if (e.status === 401) {
          // Clear wrong password immediately so it never stays stuck in localStorage
          client.setPassword('');
          applyMode('password', t('Incorrect password! Please try again.'));
        } else if (e.status === 403) {
          applyMode('forbidden', e.message || t('Access Denied: Client ID not authorized'));
        } else {
          applyMode('network', e.message || t('Cannot connect to Server Workspace.'));
        }
      } finally {
        submitBtn.disabled = false;
        if (mode === 'password') {
          submitBtn.textContent = t('Connect');
        } else {
          submitBtn.textContent = t('Retry');
        }
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    }

    closeBtn.addEventListener('click', () => finish(false));
    cancelBtn.addEventListener('click', () => finish(false));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(false);
    });
    changePwdBtn.addEventListener('click', () => {
      client.setPassword('');
      pwdInput.value = '';
      applyMode('password', '');
    });
    submitBtn.addEventListener('click', handleSubmit);
    document.addEventListener('keydown', onKeyDown);

    applyMode(initialMode, initialError);
  });
}

/**
 * Ensure the workspace client is connected & authenticated.
 * If 401/403 occurs, presents the interactive modal allowing unlimited retries.
 * @param {import('./workspace-client.js').WorkspaceClient} client
 * @param {object} [options]
 * @param {boolean} [options.forcePrompt=false]
 * @returns {Promise<boolean>}
 */
export async function ensureWorkspaceAuth(client, options = {}) {
  const { forcePrompt = false } = options;

  if (!forcePrompt) {
    try {
      const ok = await client.checkConnection();
      if (ok) return true;
    } catch (e) {
      if (e.status === 401) {
        const hadSavedPwd = Boolean(client.getPassword());
        if (hadSavedPwd) {
          client.setPassword('');
        }
        return _openSharedAuthDialog(client, {
          initialMode: 'password',
          initialError: hadSavedPwd ? t('Saved password is incorrect or expired. Please enter password again.') : '',
        });
      }
      if (e.status === 403) {
        return _openSharedAuthDialog(client, {
          initialMode: 'forbidden',
          initialError: e.message || t('Access Denied: Client ID not authorized'),
        });
      }
    }
    return _openSharedAuthDialog(client, {
      initialMode: 'network',
      initialError: t('Cannot connect to Server Workspace.'),
    });
  }

  return _openSharedAuthDialog(client, {
    initialMode: 'password',
    initialError: '',
  });
}

function _openSharedAuthDialog(client, options) {
  if (pendingAuthPromise) return pendingAuthPromise;
  pendingAuthPromise = showWorkspaceAuthDialog(client, options).finally(() => {
    pendingAuthPromise = null;
  });
  return pendingAuthPromise;
}
