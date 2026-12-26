import { EXERCISES } from './exercises';
import type { Data, Settings } from './types';
export const settings0 = (): Settings => ({
  id: 'settings', updatedAt: 0, weightUnit: 'lb', lengthUnit: 'in', startDay: null, proteinGoal: null, barrel: 'u100-100', tested: false, theme: 'auto',
  weekStart: 1, logging: 'live', restSec: 120, restSound: true, restAwake: true, lastBackup: null, firstUse: null, mainProtocolId: null, dismissed: {}, sample: false, onboarded: false, calendarNames: false, calendarMade: null, today: null,
});
export const empty = (): Data => ({ settings: settings0(), protocols: [], doses: [], vials: [], workouts: [], exercises: EXERCISES.map((e) => ({ ...e })), routines: [], body: [], breaks: [] });
