import { useCol } from './data';
export type ModuleState = 'disabled' | 'internal' | 'public';
/** Module states drive navigation and quick actions. Disabled modules keep all history (S2, T10). */
export function useModules() {
  const { data, loading } = useCol<{ name: string; state: ModuleState }>('modules');
  const map = Object.fromEntries(data.map((m) => [m.id, m.state])) as Record<string, ModuleState>;
  return { loading, modules: data, on: (id: string) => (map[id] ?? 'disabled') !== 'disabled' };
}
