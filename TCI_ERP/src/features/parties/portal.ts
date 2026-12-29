/** What the policyholder sees of its policy's parties (0138): the bank a claim
 * is paid to and the broker, never the commission. */

import { useQuery } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'

export interface MyPolicyParty {
  policy_id: string
  kind: 'payee' | 'broker'
  name: string
  all_buyers: boolean
  buyers: string[]
  reference: string | null
  valid_from: string | null
}

export function useMyPolicyParties() {
  return useQuery({
    queryKey: ['portal', 'policy-parties'],
    queryFn: async (): Promise<MyPolicyParty[]> => {
      const { data, error } = await tci().rpc('client_policy_parties')
      if (error) throw error
      return (data ?? []) as MyPolicyParty[]
    },
  })
}
