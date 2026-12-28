import { Link, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { passkeysPossible, signWithPasskey } from '../app/passkey.ts'
import { signedIn, useConfig, useLook, useMaybeMe } from '../app/session.tsx'
import { api, useApi } from '../lib/api.ts'
import { getLocale, languages, setLocale, t } from '../lib/i18n.ts'
import { place } from '../lib/place.ts'
import {
  Button,
  buttonClass,
  codeText,
  EmptyState,
  errorText,
  Field,
  Form,
  Input,
  Logo,
  Note,
  PasswordInput,
  Select,
  Skeleton,
  useAction,
} from '../ui/core.tsx'

const param = (n: string) => new URLSearchParams(place.search).get(n) ?? ''
/** Only addresses inside this panel, never another site. */
const next = () => {
  const n = param('next')
  return n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') ? n : '/'
}
function Frame({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const look = useLook()
  useEffect(() => {
    document.title = `${title} · ${look.name}`
  }, [title, look.name])
  const legal = Object.entries({
    terms: t('Terms'),
    privacy: t('Privacy'),
    imprint: t('Legal notice'),
  }).filter(([k]) => look.legal[k])
  return (
    <div className="grid min-h-dvh md:grid-cols-[minmax(340px,460px)_1fr]">
      <main className="flex flex-col border-e bg-side px-10 py-8 max-sm:px-5">
        <p className="flex items-center gap-2 text-lg font-semibold">
          {look.branding.logoUrl ? <img src={look.branding.logoUrl} alt="" className="h-7" /> : <Logo />}
          {look.name}
        </p>
        <div className="my-auto grid gap-5 py-10">
          <div>
            <h1>{title}</h1>
            {hint && <p className="mt-1 text-dim">{hint}</p>}
          </div>
          {children}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-dim">
          {legal.map(([k, l]) => (
            <a key={k} href={look.legal[k]} target="_blank" rel="noreferrer" className="hover:text-ink">
              {l}
            </a>
          ))}
          {look.statuspage && (
            <Link to="/status" className="hover:text-ink">
              {t('Status')}
            </Link>
          )}
          <Select
            aria-label={t('Language')}
            className="ms-auto w-36"
            value={getLocale()}
            onChange={(e) => {
              localStorage.setItem('airlink.locale', e.target.value)
              void setLocale(e.target.value)
            }}
            options={Object.entries(languages).map(([value, label]) => ({ value, label }))}
          />
        </div>
      </main>
      <div
        aria-hidden
        className="relative overflow-hidden max-md:hidden"
        style={
          look.branding.loginBackground
            ? { background: `center / cover url(${JSON.stringify(look.branding.loginBackground)})` }
            : undefined
        }
      >
        {!look.branding.loginBackground && (
          <svg
            className="absolute inset-0 size-full text-line"
            preserveAspectRatio="xMidYMid slice"
            viewBox="0 0 800 800"
          >
            {/* The plane of the logo and its way through the air */}
            {Array.from({ length: 13 }, (_, i) => (
              <path
                key={i}
                transform={`translate(${66 - i * 24} ${190 + i * 9.4}) scale(4.9)`}
                d="M47.6 7.8 57.8 2.5l45.4 20.1 18-7.1c6-2.2 11-.8 15 3.1 4.4 3.8 3.1 6.6-.5 7.9L83.1 46.9 48 51.1c-2.3 0-4-.6-6.2-2.1L23.1 35l14.4-6L54 38.8l22.9-8.2z"
                fill="none"
                stroke="currentColor"
                vectorEffect="non-scaling-stroke"
                opacity={1 - i * 0.075}
              />
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}
function Captcha({ onToken }: { onToken: (t: string) => void }) {
  const { captcha } = useConfig()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!captcha || !ref.current) return
    const turn = captcha.kind === 'turnstile'
    const name = turn ? 'turnstile' : 'hcaptcha'
    const draw = () =>
      (window as any)[name].render(ref.current, {
        sitekey: captcha.siteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        theme: document.documentElement.dataset.theme,
      })
    if ((window as any)[name]) return void draw()
    const s = document.createElement('script')
    s.src = turn
      ? 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      : 'https://js.hcaptcha.com/1/api.js?render=explicit'
    s.onload = draw
    document.head.append(s)
  }, [])
  return captcha ? <div ref={ref} /> : null
}
/** Set by a sign-in link when the account also asks for a second factor. */
let secondStep = ''
/** The target of links that billing systems create for their customers. */
export function SignInLink() {
  const me = useMaybeMe()
  const go = useNavigate()
  const enter = useAction(async () => {
    const r = await api.post('/auth/link', { body: { token: param('token') } })
    if (r.status === 'two_factor') secondStep = r.challenge!
    if (r.status === 'ok') await signedIn()
    void go(
      r.status === 'ok'
        ? { to: next(), replace: true }
        : { to: '/login', search: { next: next() } as never, replace: true },
    )
  })
  const started = useRef(false)
  useEffect(() => {
    if (me.isLoading || me.data || started.current) return
    started.current = true
    void enter.run()
  }, [me.isLoading, me.data])
  return (
    <Frame title={t('Sign in')}>
      {enter.error ? (
        <>
          <Note kind="bad">{errorText(enter.error)}</Note>
          <Link to="/login" className={buttonClass()}>
            {t('Back to sign in')}
          </Link>
        </>
      ) : me.data ? (
        <>
          <Note>
            {t('You are signed in as {name}. This link may belong to another account.', {
              name: me.data.username,
            })}
          </Note>
          <Button variant="primary" busy={enter.busy} onClick={() => enter.run()}>
            {t('Use the link')}
          </Button>
          <Link to="/" className={buttonClass()}>
            {t('Stay signed in as {name}', { name: me.data.username })}
          </Link>
        </>
      ) : (
        <Skeleton rows={1} />
      )}
    </Frame>
  )
}
export function Login() {
  const cfg = useConfig()
  const me = useMaybeMe()
  const go = useNavigate()
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [challenge, setChallenge] = useState(secondStep)
  const [code, setCode] = useState('')
  const [mailed, setMailed] = useState(false)
  useEffect(() => {
    secondStep = ''
  }, [])
  const enter = async () => {
    await signedIn()
    void go({ to: next(), replace: true })
  }
  const key = useAction(async () => {
    await signWithPasskey()
    await enter()
  })
  useEffect(() => {
    if (cfg.setupRequired) void go({ to: '/setup', replace: true })
    else if (me.data) void go({ to: next(), replace: true })
  }, [me.data, cfg.setupRequired])
  if (mailed)
    return (
      <Frame title={t('Confirm your email')} hint={t('We sent you a link. Open it to finish.')}>
        <Button onClick={() => setMailed(false)}>{t('Back to sign in')}</Button>
      </Frame>
    )
  if (challenge)
    return (
      <Frame
        title={t('Second step')}
        hint={t('Enter the code from your authenticator app or one of your recovery codes.')}
      >
        <Form
          submit={t('Sign in')}
          cancel={() => setChallenge('')}
          onSubmit={async () => {
            await api.post('/auth/login/second-factor', { body: { challenge, code } })
            await enter()
          }}
        >
          <Field label={t('Code')}>
            <Input
              autoFocus
              required
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="font-mono"
            />
          </Field>
        </Form>
      </Frame>
    )
  return (
    <Frame title={t('Sign in')}>
      {param('error') && <Note kind="bad">{codeText(param('error'))}</Note>}
      <Form
        className="[&_button[type=submit]]:w-full"
        submit={t('Sign in')}
        onSubmit={async () => {
          const r = await api.post('/auth/login', { body: { login, password, captcha } })
          if (r.status === 'two_factor') setChallenge(r.challenge!)
          else if (r.status === 'verify_email') setMailed(true)
          else await enter()
        }}
      >
        <Field label={t('Email or username')}>
          <Input
            autoFocus
            required
            autoComplete="username webauthn"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        </Field>
        <Field label={t('Password')}>
          <PasswordInput
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Captcha onToken={setCaptcha} />
      </Form>
      {(cfg.providers.length > 0 || (cfg.passkeys && passkeysPossible())) && (
        <div className="grid gap-2 border-t pt-5">
          {cfg.passkeys && passkeysPossible() && (
            <Button busy={key.busy} onClick={() => key.run()}>
              {t('Use a passkey')}
            </Button>
          )}
          {cfg.providers.map((p) => (
            <a key={p.slug} href={`/api/v1/auth/oidc/${p.slug}/start`} className={buttonClass()}>
              {t('Continue with {name}', { name: p.name })}
            </a>
          ))}
        </div>
      )}
      <p className="flex justify-between gap-4 text-sm">
        <Link to="/forgot" className="link">
          {t('Forgot your password?')}
        </Link>
        {cfg.registration && (
          <Link to="/register" className="link">
            {t('Create account')}
          </Link>
        )}
      </p>
    </Frame>
  )
}
function Account({
  token,
  invite,
  email: given,
  submit,
}: {
  token?: string
  invite?: string
  email?: string
  submit: string
}) {
  const go = useNavigate()
  const [email, setEmail] = useState(given ?? '')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [mailed, setMailed] = useState(false)
  if (mailed)
    return (
      <Note kind="ok" title={t('Confirm your email')}>
        {t('We sent you a link. Open it to finish.')}
      </Note>
    )
  return (
    <Form
      className="[&_button[type=submit]]:w-full"
      submit={submit}
      onSubmit={async () => {
        const locale = getLocale() as 'en'
        const r = token
          ? await api.post('/auth/setup', { body: { token, email, username, password, locale } })
          : await api.post('/auth/register', {
              body: { email, username, password, locale, captcha, ...(invite ? { invite } : {}) },
            })
        if (r.status === 'verify_email') setMailed(true)
        else {
          await signedIn()
          void go({ to: token ? '/admin/nodes' : '/', replace: true })
        }
      }}
    >
      <Field label={t('Email')} name="email">
        <Input
          type="email"
          required
          autoFocus={!given}
          readOnly={!!given}
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label={t('Username')} name="username" hint={t('Letters, digits, dots, dashes and underscores.')}>
        <Input
          required
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </Field>
      <Field
        label={t('Password')}
        name="password"
        hint={t('At least 10 characters. A few random words work well.')}
      >
        <PasswordInput
          required
          minLength={10}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      {!token && !invite && <Captcha onToken={setCaptcha} />}
    </Form>
  )
}
export function Setup() {
  const cfg = useConfig()
  const [token, setToken] = useState(param('token'))
  const [entered, setEntered] = useState(!!param('token'))
  if (!cfg.setupRequired)
    return (
      <Frame title={t('Airlink is already set up')}>
        <Link to="/login" className={buttonClass('primary')}>
          {t('Sign in')}
        </Link>
      </Frame>
    )
  if (!entered)
    return (
      <Frame
        title={t('Set up Airlink')}
        hint={t(
          'The installer printed a setup link. Open it, or paste the code from its end here. You can create a new one with “airlink setup-link”.',
        )}
      >
        <Form submit={t('Continue')} onSubmit={async () => setEntered(true)}>
          <Field label={t('Setup code')}>
            <Input
              required
              value={token}
              onChange={(e) => setToken(e.target.value.trim().replace(/^.*token=/, ''))}
              className="font-mono"
            />
          </Field>
        </Form>
      </Frame>
    )
  return (
    <Frame title={t('Create the first administrator')} hint={t('You can invite more people later.')}>
      <Account token={token} submit={t('Create account')} />
    </Frame>
  )
}
export function Register() {
  const cfg = useConfig()
  return (
    <Frame title={t('Create account')}>
      {cfg.registration ? (
        <Account submit={t('Create account')} />
      ) : (
        <EmptyState title={t('Registration is closed')} hint={t('Ask an administrator for an invitation.')} />
      )}
      <Link to="/login" className="link text-sm">
        {t('I already have an account')}
      </Link>
    </Frame>
  )
}
export function Forgot() {
  const [email, setEmail] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [sent, setSent] = useState(false)
  return (
    <Frame title={t('Reset your password')}>
      {sent ? (
        <Note kind="ok">
          {t('If an account uses this address, a link is on its way. It works for one hour.')}
        </Note>
      ) : (
        <Form
          submit={t('Send link')}
          onSubmit={async () => {
            await api.post('/auth/password/forgot', { body: { email, captcha } })
            setSent(true)
          }}
        >
          <Field label={t('Email')}>
            <Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Captcha onToken={setCaptcha} />
        </Form>
      )}
      <Link to="/login" className="link text-sm">
        {t('Back to sign in')}
      </Link>
    </Frame>
  )
}
export function Reset() {
  const go = useNavigate()
  const [password, setPassword] = useState('')
  return (
    <Frame title={t('Choose a new password')} hint={t('This signs out all other devices.')}>
      <Form
        submit={t('Save password')}
        onSubmit={async () => {
          await api.post('/auth/password/reset', { body: { token: param('token'), password } })
          void go({ to: '/login', replace: true })
        }}
      >
        <Field
          label={t('New password')}
          name="password"
          hint={t('At least 10 characters. A few random words work well.')}
        >
          <PasswordInput
            required
            autoFocus
            minLength={10}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </Form>
    </Frame>
  )
}
/** The first login with the password from the installer. */
export function Welcome() {
  const go = useNavigate()
  const me = useMaybeMe()
  const [old, setOld] = useState('')
  const [password, setPassword] = useState('')
  const open = me.data?.passwordChangeRequired
  useEffect(() => {
    if (!me.isLoading && !open) void go({ to: '/', replace: true })
  }, [me.isLoading, open])
  if (!open) return null
  return (
    <Frame
      title={t('Choose your own password')}
      hint={t('The password from the installer was on a screen, so it only works for the first sign-in.')}
    >
      <Form
        submit={t('Save password')}
        onSubmit={async () => {
          await api.post('/account/password', { body: { currentPassword: old, newPassword: password } })
          await signedIn()
          void go({ to: '/', replace: true })
        }}
      >
        <input type="text" hidden readOnly autoComplete="username" value={me.data!.username} />
        <Field label={t('Password from the installer')} name="currentPassword">
          <PasswordInput
            required
            autoFocus
            autoComplete="current-password"
            value={old}
            onChange={(e) => setOld(e.target.value)}
          />
        </Field>
        <Field
          label={t('New password')}
          name="newPassword"
          hint={t('At least 10 characters. A few random words work well.')}
        >
          <PasswordInput
            required
            minLength={10}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </Form>
      <p className="text-sm text-dim">
        {t('Afterwards you can change your username and email under “Account” and invite more people.')}
      </p>
    </Frame>
  )
}
export function Verify() {
  const [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait')
  useEffect(() => {
    api.post('/auth/verify', { body: { token: param('token') } }).then(
      () => setState('ok'),
      () => setState('bad'),
    )
  }, [])
  return (
    <Frame title={t('Confirm your email')}>
      {state === 'wait' ? (
        <Skeleton rows={1} />
      ) : state === 'ok' ? (
        <>
          <Note kind="ok">{t('Your email address is confirmed.')}</Note>
          <Link to="/" className={buttonClass('primary')}>
            {t('Continue')}
          </Link>
        </>
      ) : (
        <Note kind="bad">{codeText('invalid_or_expired_token')}</Note>
      )}
    </Frame>
  )
}
export function Invite() {
  const token = param('token')
  const q = useApi('/auth/invite', { query: { token } as any }, { retry: false })
  const me = useMaybeMe()
  const go = useNavigate()
  const accept = useAction(async () => {
    await api.post('/auth/invite/accept', { body: { token } })
    void go({ to: '/', replace: true })
  })
  const what = q.data?.server ? t('You get access to {server}.', { server: q.data.server }) : undefined
  if (q.isLoading || me.isLoading)
    return (
      <Frame title={t('Invitation')}>
        <Skeleton rows={2} />
      </Frame>
    )
  if (!q.data)
    return (
      <Frame title={t('Invitation')}>
        <Note kind="bad">{codeText('invalid_or_expired_token')}</Note>
      </Frame>
    )
  if (me.data)
    return (
      <Frame title={t('Invitation')} hint={what}>
        <Button variant="primary" busy={accept.busy} onClick={() => accept.run()}>
          {t('Accept as {name}', { name: me.data.username })}
        </Button>
      </Frame>
    )
  return (
    <Frame title={t('Create account')} hint={what}>
      <Account invite={token} email={q.data.email} submit={t('Create account and accept')} />
      <Link to="/login" search={{ next: `/invite?token=${token}` } as any} className="link text-sm">
        {t('I already have an account')}
      </Link>
    </Frame>
  )
}
