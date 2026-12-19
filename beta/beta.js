(() => {
  const form = document.querySelector('#beta-signup');
  const endpoint = form.dataset.endpoint.trim();
  if (!endpoint) return;

  const submit = form.querySelector('button');
  const status = document.querySelector('#beta-status');
  const error = document.querySelector('#beta-error');
  const success = document.querySelector('#beta-success');
  const invite = document.querySelector('#beta-invite');
  const source = new URLSearchParams(location.search).get('src') || '';
  const validInvite = /^https:\/\/(?:discord\.gg\/|discord\.com\/invite\/)[a-zA-Z0-9_-]+\/?$/;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;

    const payload = Object.fromEntries(new FormData(form));
    payload.consent = form.elements.consent.checked;
    payload.src = /^[a-z0-9_][a-z0-9_-]{0,39}$/i.test(source) ? source : 'direct';
    error.hidden = true;
    submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    status.textContent = 'Saving your signup…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      // A simple POST allows Apps Script to redirect to its JSON response without a CORS preflight.
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(payload),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      if (!response.ok) throw new Error('Request failed');
      const result = await response.json();
      if (result.ok !== true || typeof result.discordUrl !== 'string' || !validInvite.test(result.discordUrl)) {
        throw new Error('Unconfirmed signup');
      }
      invite.value = result.discordUrl;
      document.querySelector('#beta-join').href = result.discordUrl;
      form.reset();
      form.hidden = true;
      success.hidden = false;
      success.querySelector('h2').focus();
    } catch {
      error.textContent = 'We couldn’t confirm your signup. Check your email address and try again.';
      error.hidden = false;
    } finally {
      clearTimeout(timeout);
      form.removeAttribute('aria-busy');
      submit.disabled = false;
      status.textContent = '';
    }
  });

  document.querySelector('#beta-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(invite.value);
      status.textContent = 'Invite link copied.';
    } catch {
      invite.focus();
      invite.select();
      status.textContent = 'Select Copy to save the highlighted invite link.';
    }
  });

  document.querySelector('#beta-fallback').hidden = true;
  form.hidden = false;
})();
