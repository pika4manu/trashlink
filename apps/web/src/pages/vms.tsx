import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { GiB, NumberInput, SizeInput, UserPicker, type UserRow } from '../app/inputs.tsx'
import { showJob } from '../app/jobs.tsx'
import { useCan, useMe } from '../app/session.tsx'
import {
  BitInput,
  type CloudDraft,
  CloudFields,
  Experimental,
  emptyCloud,
  FirewallFields,
  useVmsLive,
  type Vm,
  VmBadge,
  VmPower,
  vmState,
} from '../app/vm.tsx'
import { api, useApi } from '../lib/api.ts'
import { bytes, percent } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  Form,
  Input,
  LinkButton,
  Load,
  Meter,
  Note,
  PageHeader,
  Panel,
  Segmented,
  Select,
  useDebounced,
} from '../ui/core.tsx'

export function Vms() {
  const can = useCan()
  const admin = can('admin.vms.read')
  const [all, setAll] = useState(() => admin && localStorage.getItem('airlink.vms') !== 'mine')
  const [search, setSearch] = useState('')
  const text = useDebounced(search)
  const q = useApi(
    '/vms',
    { query: { all: String(all) as any, search: text } },
    { keep: true, refetchInterval: 30_000 },
  )
  useVmsLive((q.data ?? []).map((v) => v.id))
  return (
    <>
      <PageHeader
        title={t('Virtual machines')}
        icon={null}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {t('Whole computers with their own system.')} <Experimental />
          </span>
        }
        actions={
          can('admin.vms.manage') && (
            <LinkButton variant="primary" to="/admin/vms/new">
              {t('Create machine')}
            </LinkButton>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {admin && (
          <Segmented
            label={t('Show')}
            value={all ? 'all' : 'mine'}
            onChange={(v) => {
              localStorage.setItem('airlink.vms', v)
              setAll(v === 'all')
            }}
            options={[
              { value: 'all', label: t('All') },
              { value: 'mine', label: t('Mine') },
            ]}
          />
        )}
        <Input
          type="search"
          aria-label={t('Search')}
          placeholder={t('Search')}
          className="max-w-72"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="panel">
        <Load
          q={q}
          empty={
            q.data &&
            !q.data.length && (
              <EmptyState
                title={text ? t('Nothing found') : t('No virtual machines yet')}
                hint={
                  text
                    ? undefined
                    : can('admin.vms.manage')
                      ? t('Switch the feature on for a node first, then create a machine.')
                      : t('Machines that an administrator gives you appear here.')
                }
                action={
                  !text && admin && <LinkButton to="/admin/virtualization">{t('Virtualization')}</LinkButton>
                }
              />
            )
          }
        >
          <ul className="rows">
            {q.data?.map((v) => (
              <Row key={v.id} v={v} owner={all} />
            ))}
          </ul>
        </Load>
      </div>
    </>
  )
}
function Row({ v, owner }: { v: Vm; owner: boolean }) {
  const on = vmState(v) === 'running'
  return (
    <li className="grid items-center gap-x-6 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_auto]">
      <div className="min-w-0">
        <Link to={`/vms/${v.id}` as any} className="font-semibold hover:underline">
          {v.name}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <VmBadge v={v} />
          <span className="truncate text-dim">
            {[v.image, v.node.name, owner && v.owner.username].filter(Boolean).join(' · ')}
          </span>
        </div>
        <div className="truncate font-mono text-sm text-dim">{v.host ?? v.addresses.join(', ')}</div>
      </div>
      <div className="grid grid-cols-3 gap-5 text-sm">
        {(
          [
            [
              'CPU',
              on ? (v.stat.cpu ?? 0) : 0,
              v.vcpus * 100,
              t('{n} vCPU', { n: v.vcpus }),
              on && percent(v.stat.cpu ?? 0),
            ],
            [
              t('Memory'),
              on ? (v.stat.memory ?? 0) : 0,
              v.memory,
              bytes(v.memory),
              on && bytes(v.stat.memory),
            ],
            [t('Disk'), v.stat.disk ?? 0, v.disk, bytes(v.disk), bytes(v.stat.disk ?? 0)],
          ] as const
        ).map(([label, value, max, total, now]) => (
          <div key={label} className="min-w-0">
            <div className="flex justify-between gap-2">
              <span className="text-dim">{label}</span>
            </div>
            <div className="truncate">
              {now && `${now} / `}
              {total}
            </div>
            <Meter value={value} max={max} label={label} plain />
          </div>
        ))}
      </div>
      <VmPower v={v} />
    </li>
  )
}

export function NewVm() {
  const me = useMe()
  const go = useNavigate()
  const q = useApi('/admin/vm', {})
  const images = useApi('/vms/images', {}).data ?? []
  const d = q.data
  const hosts = d?.hosts.filter((h) => h.enabled && h.roles.includes('compute')) ?? []
  const [picked, setNode] = useState('')
  const host = hosts.find((h) => h.nodeId === picked) ?? hosts.find((h) => h.online) ?? hosts[0]
  const pools = d?.pools.filter((p) => p.nodeId === host?.nodeId && p.kinds.includes('disks')) ?? []
  const nets = d?.networks.filter((n) => n.nodeId === host?.nodeId) ?? []
  const [name, setName] = useState('')
  const [owner, setOwner] = useState<Pick<UserRow, 'id' | 'username' | 'email'> | null>({
    id: me.id,
    username: me.username,
    email: me.email,
  })
  const [imageId, setImage] = useState('')
  const image = images.find((i) => i.id === imageId) ?? images[0]
  const [vcpus, setCpus] = useState(2)
  const [memory, setMemory] = useState(2 * GiB)
  const [disk, setDisk] = useState(20 * GiB)
  const [more, setMore] = useState<{ poolId: string; size: number }[]>([])
  const [poolId, setPool] = useState('')
  const [v4, setV4] = useState<string | null>(null)
  const [v6, setV6] = useState<string | null>(null)
  const [ip, setIp] = useState('')
  const [cloud, setCloud] = useState<CloudDraft | null>(null)
  const [cpuPercent, setPercent] = useState(0)
  const [network, setNetwork] = useState(0)
  const [uefi, setUefi] = useState(false)
  const [autoName, setAuto] = useState(true)
  const [limits, setLimits] = useState({ backups: 3, forwards: 10 })
  const [firewall, setFirewall] = useState<any>({ denyIn: false, denyOut: false, blockMail: true, rules: [] })
  const is6 = (n: { cidr: string }) => n.cidr.includes(':')
  const four = nets.filter((n) => !is6(n))
  const six = nets.filter(is6)
  const n4 = v4 === null ? (four[0]?.id ?? '') : four.some((n) => n.id === v4) ? v4 : ''
  const n6 = v6 === null ? (six[0]?.id ?? '') : six.some((n) => n.id === v6) ? v6 : ''
  const c = cloud ?? emptyCloud(image?.username || 'admin')
  const pool = pools.find((p) => p.id === poolId) ?? pools[0]
  if (!d) return <Load q={q}>{null}</Load>
  if (!host || !image || !pool)
    return (
      <>
        <PageHeader title={t('Create machine')} />
        <div className="panel">
          <EmptyState
            title={
              !host
                ? t('No node can run virtual machines yet')
                : !image
                  ? t('There are no images yet')
                  : t('This node has no storage for disks')
            }
            hint={t('Set this up first.')}
            action={
              <LinkButton
                variant="primary"
                to={!host || !pool ? '/admin/virtualization' : '/admin/virtualization/images'}
              >
                {t('Virtualization')}
              </LinkButton>
            }
          />
        </div>
      </>
    )
  const room = host.room
  return (
    <>
      <PageHeader title={t('Create machine')} description={<Experimental />} />
      <Form
        className="max-w-4xl"
        submit={t('Create machine')}
        onSubmit={async () => {
          const r = await api.post('/vms', {
            body: {
              name,
              nodeId: host.nodeId,
              ownerId: owner!.id,
              imageId: image.id,
              vcpus,
              memory,
              cpuPercent,
              network,
              disks: [
                { poolId: pool.id, size: disk },
                ...more.map((m) => ({ ...m, poolId: m.poolId || pool.id })),
              ],
              networks: [n4 && { id: n4, ...(ip ? { ip } : {}) }, n6 && { id: n6 }].filter((x) => !!x),
              cloud: { ...c, password: c.password || undefined } as any,
              uefi,
              autoName,
              limits,
              firewall,
            },
          })
          showJob(r.jobId)
          await go({ to: `/vms/${r.id}` as any })
        }}
      >
        <Panel title={t('System')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Name')} name="name">
              <Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={t('Owner')} name="ownerId">
              <UserPicker value={owner} onChange={setOwner} />
            </Field>
            <Field
              label={t('System')}
              name="imageId"
              hint={
                image.kind === 'iso'
                  ? t(
                      'The installer starts on the screen of the machine. You set up the network there by hand.',
                    )
                  : t('Ready to use after the first start.')
              }
            >
              <Select
                value={image.id}
                onChange={(e) => {
                  setImage(e.target.value)
                  setCloud(null)
                }}
              >
                {images.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                    {i.kind === 'iso' ? ' (ISO)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Node')} name="nodeId">
              <Select
                value={host.nodeId}
                onChange={(e) => setNode(e.target.value)}
                options={hosts.map((h) => ({
                  value: h.nodeId,
                  label: h.online ? h.name : `${h.name} (${t('offline')})`,
                }))}
              />
            </Field>
          </div>
        </Panel>
        {image.kind === 'cloud' && (
          <Panel title={t('Access')} description={t('cloud-init sets this up at the first start.')}>
            <div className="grid gap-4">
              <CloudFields key={image.id} value={c} onChange={setCloud} />
            </div>
          </Panel>
        )}
        <Panel title={t('Resources')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={t('vCPUs')}
              name="vcpus"
              hint={
                room.cpu.max === null
                  ? t('No limit on this node')
                  : t('{n} of {total} free', {
                      n: Math.max(0, room.cpu.max - room.cpu.used),
                      total: room.cpu.max,
                    })
              }
            >
              <NumberInput required min={1} max={256} value={vcpus} onChange={setCpus} />
            </Field>
            <Field
              label={t('Memory')}
              name="memory"
              hint={
                room.memory.max === null
                  ? t('No limit on this node')
                  : t('{n} of {total} free', {
                      n: bytes(Math.max(0, room.memory.max - room.memory.used)),
                      total: bytes(room.memory.max),
                    })
              }
            >
              <SizeInput zero={false} value={memory} onChange={setMemory} />
            </Field>
            <Field
              label={t('Disk')}
              name="disks.0.size"
              hint={image.minDisk > 0 ? t('At least {size}', { size: bytes(image.minDisk) }) : undefined}
            >
              <SizeInput zero={false} value={disk} onChange={setDisk} />
            </Field>
            {pools.length > 1 && (
              <Field label={t('Storage')}>
                <Select
                  value={pool.id}
                  onChange={(e) => setPool(e.target.value)}
                  options={pools.map((p) => ({
                    value: p.id,
                    label: t('{name} ({size} free)', { name: p.name, size: bytes(p.total - p.used) }),
                  }))}
                />
              </Field>
            )}
          </div>
          {more.map((m, i) => (
            <div key={i} className="mt-4 flex flex-wrap items-end gap-3">
              <Field label={t('Disk {n}', { n: i + 2 })} name={`disks.${i + 1}.size`}>
                <SizeInput
                  zero={false}
                  value={m.size}
                  onChange={(size) => setMore(more.map((x, n) => (n === i ? { ...x, size } : x)))}
                />
              </Field>
              <Field label={t('Storage')}>
                <Select
                  value={m.poolId || pool.id}
                  onChange={(e) =>
                    setMore(more.map((x, n) => (n === i ? { ...x, poolId: e.target.value } : x)))
                  }
                  options={pools.map((p) => ({ value: p.id, label: p.name }))}
                />
              </Field>
              <Button variant="ghost" onClick={() => setMore(more.filter((_, n) => n !== i))}>
                {t('Remove')}
              </Button>
            </div>
          ))}
          <div className="mt-4">
            <Button size="sm" onClick={() => setMore([...more, { poolId: '', size: 20 * GiB }])}>
              {t('Another disk')}
            </Button>
          </div>
        </Panel>
        <Panel title={t('Network')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="IPv4">
              <Select value={n4} onChange={(e) => setV4(e.target.value)}>
                <option value="">{t('None')}</option>
                {four.map((n) => (
                  <option key={n.id} value={n.id}>
                    {`${n.name} · ${n.cidr}`}
                  </option>
                ))}
              </Select>
            </Field>
            {n4 && (
              <Field label={t('Address')} name="networks.0.ip" optional>
                <Input
                  className="font-mono text-sm"
                  placeholder={t('The next free one')}
                  value={ip}
                  onChange={(e) => setIp(e.target.value.trim())}
                />
              </Field>
            )}
            <Field label="IPv6">
              <Select value={n6} onChange={(e) => setV6(e.target.value)}>
                <option value="">{t('None')}</option>
                {six.map((n) => (
                  <option key={n.id} value={n.id}>
                    {`${n.name} · ${n.cidr}`}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {four.find((n) => n.id === n4)?.nat && (
            <p className="mt-3 text-sm text-dim">
              {t(
                'The machine shares the address of the node. SSH gets its own port there, and you can open more later.',
              )}
            </p>
          )}
          {host.naming && (
            <div className="mt-4">
              <Checkbox
                label={t('Give it a name')}
                hint={
                  <span className="font-mono">{`${host.naming.pattern}.${d.domains.find((x) => x.id === host.naming!.domainId)?.name ?? ''}`}</span>
                }
                checked={autoName}
                onChange={(e) => setAuto(e.target.checked)}
              />
            </div>
          )}
          <details className="mt-4">
            <summary className="text-dim">{t('Firewall')}</summary>
            <div className="mt-3">
              <FirewallFields value={firewall} onChange={setFirewall} />
            </div>
          </details>
        </Panel>
        <details className="panel px-5 py-4">
          <summary>{t('Advanced limits')}</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label={t('CPU in percent')} hint={t('100 is one full core. Empty means no limit.')}>
              <NumberInput
                min={0}
                placeholder={t('No limit')}
                value={cpuPercent || null}
                onChange={setPercent}
              />
            </Field>
            <Field label={t('Network in Mbit/s')}>
              <BitInput value={network} onChange={setNetwork} />
            </Field>
            <Field label={t('Backups the owner may keep')}>
              <NumberInput
                min={0}
                max={1000}
                value={limits.backups}
                onChange={(backups) => setLimits({ ...limits, backups })}
              />
            </Field>
            <Field label={t('Ports the owner may open')}>
              <NumberInput
                min={0}
                max={1000}
                value={limits.forwards}
                onChange={(forwards) => setLimits({ ...limits, forwards })}
              />
            </Field>
            <Checkbox
              label={t('Start with UEFI')}
              hint={t('For systems that need it, such as newer Windows versions.')}
              checked={uefi}
              onChange={(e) => setUefi(e.target.checked)}
            />
          </div>
        </details>
        {host.emulation && !(host.report as any).kvm && (
          <Note kind="warn">
            {t('This node has no hardware virtualization. Machines are emulated and very slow.')}
          </Note>
        )}
      </Form>
    </>
  )
}
