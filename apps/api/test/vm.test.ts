import { afterAll, beforeAll, expect, test } from 'vitest'
import { uuidv7 } from '../src/core/crypto.ts'
import { db } from '../src/db/index.ts'
import { addressing, cloudInit, sha512crypt } from '../src/modules/vm/cloudinit.ts'
import { checkRoom, range, takeAddress } from '../src/modules/vm/core.ts'
import { boot, server, shutdown, user } from './helpers.ts'

beforeAll(boot)
afterAll(shutdown)
const GB = 1024 ** 3

test('passwords use the format that Linux understands', () => {
  // openssl passwd -6 -salt saltstring 'Hello world!'
  expect(sha512crypt('Hello world!', 'saltstring')).toBe(
    '$6$saltstring$svn8UoSVapNtMuq1ukKS4tPQd8iKwSMHWjl/O817G3uBnIFNjnQJuesI68u4OTLiBFdcbYEdFCoEOfaS35inz1',
  )
})
test('text of a user cannot become other settings of cloud-init', () => {
  const evil = 'x"\nruncmd:\n  - reboot'
  const c = cloudInit({
    id: 'a',
    revision: 1,
    hostname: 'web',
    fqdn: null,
    os: 'debian',
    mac: '52:54:00:00:00:01',
    cloud: {
      username: 'admin',
      hash: null,
      sshKeys: [evil],
      packages: [],
      upgrade: false,
      commands: [evil],
      custom: '',
    },
    addresses: [{ ip: '10.0.0.2', cidr: '10.0.0.0/24', gateway: '10.0.0.1' }],
    dns: ['1.1.1.1'],
  })
  expect(JSON.stringify(c)).not.toMatch(/\\nruncmd:\\n {2}- reboot/)
})
test('networks give out the right addresses', () => {
  const free = (cidr: string) => {
    const r = range({ cidr, gateway: null, first: null, last: null })
    return Number(r.to - r.from) + 1
  }
  expect([free('10.0.0.0/24'), free('203.0.113.8/29'), free('203.0.113.8/32')]).toEqual([254, 6, 1])
  expect(addressing('2001:db8::2', '2001:db8::/64', null)).toMatchObject({ prefix: 128, onLink: true })
})

async function setup(memory = 8 * GB) {
  const owner = await user()
  const { node } = await server(owner.id)
  await db
    .updateTable('nodes')
    .set({ info: JSON.stringify({ cpuThreads: 4, memoryTotal: memory }) })
    .where('id', '=', node)
    .execute()
  await db.insertInto('vm_hosts').values({ node_id: node, enabled: true }).execute()
  const [net, vm] = [uuidv7(), uuidv7()]
  await db
    .insertInto('vm_networks')
    .values({ id: net, node_id: node, name: 'n', cidr: '10.9.0.0/30', gateway: '10.9.0.1', nat: true })
    .execute()
  const add = (id: string) =>
    db
      .insertInto('vms')
      .values({
        id,
        name: 'vm',
        node_id: node,
        owner_id: owner.id,
        vcpus: 1,
        memory: GB,
        mac: `52:54:00:${id.slice(-6).replace(/(..)(..)(..)/, '$1:$2:$3')}`,
        status: 'ready',
      })
      .execute()
  await add(vm)
  return { owner, node, net, vm, add }
}
test('an address is never given out twice', async () => {
  const s = await setup()
  const other = uuidv7()
  await s.add(other)
  const take = (id: string) => db.transaction().execute((t) => takeAddress(t, s.node, s.net, id))
  const r = await Promise.allSettled([take(s.vm), take(other)])
  expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected'])
})
test('a node does not give out more than allowed', async () => {
  const s = await setup()
  const need = (memory: number, vcpus = 1) => checkRoom(s.node, { vcpus, memory, disks: [] })
  await expect(need(6 * GB)).resolves.toBeUndefined()
  await expect(need(7 * GB)).rejects.toMatchObject({ code: 'vm_no_room' })
  await expect(need(GB, 16)).rejects.toMatchObject({ code: 'vm_no_room' })
  await db
    .updateTable('vm_hosts')
    .set({ over: JSON.stringify({ cpu: null, memory: 100, disk: 0 }) })
    .where('node_id', '=', s.node)
    .execute()
  await expect(need(14 * GB, 200)).resolves.toBeUndefined()
})
test('machines belong to their owner, and administration needs its own right', async () => {
  const s = await setup()
  const [other, reader] = [await user(), await user(['admin.vms.read'])]
  const at = `/vms/${s.vm}`
  const status = async (who: typeof other, method: string, path: string, body?: unknown) =>
    (await who.call(method, path, body)).status
  expect(await status(s.owner, 'GET', at)).toBe(200)
  expect(await status(other, 'GET', at)).toBe(404)
  expect(await status(other, 'POST', `${at}/power`, { action: 'start' })).toBe(404)
  expect(await status(other, 'DELETE', at)).toBe(403)
  // Owners cannot give themselves more.
  expect(await status(s.owner, 'PATCH', at, { memory: 64 * GB })).toBe(403)
  expect(await status(s.owner, 'GET', '/admin/vm')).toBe(403)
  // Only administrators create machines.
  const id = crypto.randomUUID()
  const made = {
    name: 'mine',
    nodeId: s.node,
    ownerId: id,
    vcpus: 1,
    memory: GB,
    disks: [{ poolId: id, size: 5 * GB }],
    imageId: id,
    networks: [],
  }
  expect(await status(s.owner, 'POST', '/vms', made)).toBe(403)
  expect(await status(reader, 'POST', '/vms', made)).toBe(403)
  expect(await status(reader, 'GET', at)).toBe(200)
  expect(await status(reader, 'GET', '/admin/vm')).toBe(200)
  for (const [m, p, b] of [
    ['POST', `${at}/power`, { action: 'stop' }],
    ['PATCH', at, { name: 'x' }],
    ['DELETE', at, undefined],
    ['POST', '/admin/vm/clusters', { name: 'x' }],
  ] as const)
    expect([p, await status(reader, m, p, b)]).toEqual([p, 403])
})
test('an owner keeps to the systems and the mail rule of the machine', async () => {
  const s = await setup()
  const admin = await user('owner')
  const at = `/vms/${s.vm}`
  const [good, bad] = [uuidv7(), uuidv7()]
  for (const id of [good, bad])
    await db
      .insertInto('vm_images')
      .values({ id, name: id, kind: 'cloud', url: `https://example.com/${id}` } as any)
      .execute()
  expect((await admin.call('PATCH', at, { limits: { images: [good], mail: false } })).status).toBe(204)
  // What was not sent stays as it was.
  expect((await s.owner.call('GET', at)).body.limits).toEqual({
    backups: 3,
    forwards: 10,
    images: [good],
    mail: false,
  })
  const cloud = { password: 'long enough' }
  const again = (imageId: string) => s.owner.call('POST', `${at}/reinstall`, { imageId, cloud })
  expect((await again(bad)).status).toBe(404)
  expect((await again(good)).body.code).toBe('node_offline')
  expect((await s.owner.call('PUT', `${at}/iso`, { imageId: bad })).status).toBe(404)
  const mail = (who: typeof admin, blockMail: boolean) => who.call('PUT', `${at}/firewall`, { blockMail })
  expect((await mail(s.owner, false)).body.code).toBe('vm_mail_blocked')
  expect((await mail(s.owner, true)).status).toBe(204)
  expect((await mail(admin, false)).status).toBe(204)
})
test('machines that take turns do not need free memory', async () => {
  const s = await setup()
  const need = { vcpus: 64, memory: 64 * GB, disks: [] }
  await expect(checkRoom(s.node, need)).rejects.toMatchObject({ code: 'vm_no_room' })
  await expect(checkRoom(s.node, need, undefined, true)).resolves.toBeUndefined()
})
test('the list of the administration finds machines by name, owner and address, and by node', async () => {
  const s = await setup()
  const elsewhere = await setup()
  const reader = await user(['admin.vms.read'])
  await db.transaction().execute((t) => takeAddress(t, s.node, s.net, s.vm))
  const { username } = await db
    .selectFrom('users')
    .select('username')
    .where('id', '=', s.owner.id)
    .executeTakeFirstOrThrow()
  const list = async (who: typeof reader, query: string) =>
    ((await who.call('GET', `/vms?${query}`)).body as { id: string }[]).map((v) => v.id)
  const all = await list(reader, 'all=true')
  expect(all).toEqual(expect.arrayContaining([s.vm, elsewhere.vm]))
  expect(await list(reader, `all=true&nodeId=${s.node}`)).toEqual([s.vm])
  expect(await list(reader, `all=true&search=${username}`)).toContain(s.vm)
  expect(await list(reader, `all=true&search=${username}`)).not.toContain(elsewhere.vm)
  expect(await list(reader, `all=true&search=10.9.0.&nodeId=${s.node}`)).toEqual([s.vm])
  expect(await list(reader, `all=true&search=10.9.0.&nodeId=${elsewhere.node}`)).toEqual([])
  // A search never shows more than somebody may see.
  expect(await list(elsewhere.owner, `all=true&search=${username}`)).toEqual([])
  expect(await list(elsewhere.owner, `search=${username}`)).toEqual([])
})
