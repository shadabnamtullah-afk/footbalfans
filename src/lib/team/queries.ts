import { queryOptions } from "@tanstack/react-query";
import { getTeamState, getTimers } from "./functions";
export const teamOptions = queryOptions({
  queryKey: ["team"],
  queryFn: () => getTeamState(),
  staleTime: 60_000,
  refetchInterval: 20_000,
  retry: 1,
});
export const timersOptions = queryOptions({
  queryKey: ["team", "timers"],
  queryFn: () => getTimers(),
  staleTime: 5_000,
  refetchInterval: 15_000,
});
