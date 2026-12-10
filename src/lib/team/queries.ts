import { queryOptions } from "@tanstack/react-query";
import { getTeamState, getTimers } from "./functions";
import { getFutsalPass } from "./pass";
export const teamOptions = queryOptions({
  queryKey: ["team"],
  queryFn: () => getTeamState(),
  staleTime: 60_000,
  gcTime: 600_000,
  refetchOnWindowFocus: false,
  retry: 1,
});
export const timersOptions = queryOptions({
  queryKey: ["team", "timers"],
  queryFn: () => getTimers(),
  staleTime: 5_000,
  refetchInterval: 30_000,
  refetchOnWindowFocus: false,
});
export const passOptions = (playerId: string) =>
  queryOptions({
    queryKey: ["pass", playerId],
    queryFn: () => getFutsalPass({ data: { playerId } }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
