import { queryOptions } from "@tanstack/react-query";
import { getTeamState, getTimers } from "./functions";
export const teamOptions = queryOptions({
  queryKey: ["team"],
  queryFn: () => getTeamState(),
  staleTime: 300_000,
  gcTime: 600_000,
  refetchInterval: 60_000,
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
