import {callRpc,type RpcStatusBody} from './caller'
import type {VaultQuery,VaultCommand,PairedArchive} from '@/domain/vault/contracts'

type Credentials = {sessionHash:string; leaseHash:string}
const credentials = (c:Credentials) => ({p_session_hash:c.sessionHash,p_lease_hash:c.leaseHash})
const intent = (key:string,hash:string) => ({p_idem_key:key,p_params_hash:hash})
export const vaultRpc = {
  vaultOpen:(c:Credentials) => callRpc<RpcStatusBody>('rpc_vault_open',credentials(c)),
  vaultClose:(c:Credentials) => callRpc<RpcStatusBody>('rpc_vault_close',credentials(c)),
  vaultRead:(c:Credentials,query:VaultQuery) =>
    callRpc<RpcStatusBody>('rpc_vault_read',{...credentials(c),p_query:query}),
  vaultWrite:(c:Credentials,command:VaultCommand,key:string,hash:string) =>
    callRpc<RpcStatusBody>('rpc_vault_write',{...credentials(c),p_command:command,...intent(key,hash)}),
  vaultExport:(c:Credentials) => callRpc<RpcStatusBody>('rpc_vault_export',credentials(c)),
  vaultRestore:(c:Credentials,doc:PairedArchive,key:string,hash:string) =>
    callRpc<RpcStatusBody>('rpc_vault_restore',{...credentials(c),p_document:doc,...intent(key,hash)})
}
