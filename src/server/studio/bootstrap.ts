// Assembles the single payload the studio client boots from: everything the
// owner needs for Today, every module tab, and the agents/activity views.

import type { SupabaseClient } from '@supabase/supabase-js';
import { istNow } from '../../lib/studio/dates';
import type {
  ActivityEvent,
  Agent,
  Approval,
  Bootstrap,
  Goal,
  MemoryEntry,
  Milestone,
  MoneyTarget,
  OwnerInfo,
  Plan,
  PlanStep,
  Prospect,
  PushInfo,
  Task,
  WorkSubmission,
} from '../../lib/studio/types';
import { getVapidConfig } from '../env';
import {
  mapActivity,
  mapAgent,
  mapApproval,
  mapGoal,
  mapMemoryEntry,
  mapMilestone,
  mapMoneyTarget,
  mapPlan,
  mapPlanStep,
  mapProspect,
  mapSubmission,
  mapTask,
} from '../mappers';
import { countSubscriptions } from '../push';
import { assertOk } from './context';

/* eslint-disable @typescript-eslint/no-explicit-any */

export async function buildPushInfo(admin: SupabaseClient): Promise<PushInfo> {
  const vapid = getVapidConfig();
  return {
    configured: vapid !== null,
    publicKey: vapid?.publicKey ?? null,
    subscriptions: await countSubscriptions(admin),
  };
}

export async function buildBootstrap(
  admin: SupabaseClient,
  owner: OwnerInfo,
  now: Date = new Date(),
): Promise<Bootstrap> {
  const [
    tasksRes,
    plansRes,
    stepsRes,
    goalsRes,
    milestonesRes,
    moneyRes,
    prospectsRes,
    approvalsRes,
    submissionsRes,
    memoryRes,
    agentsRes,
    activityRes,
    push,
  ] = await Promise.all([
    admin.from('tasks').select('*').order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }),
    admin.from('plans').select('*').order('created_at', { ascending: false }),
    admin.from('plan_steps').select('*').order('position', { ascending: true }),
    admin.from('goals').select('*').order('created_at', { ascending: true }),
    admin.from('milestones').select('*').order('position', { ascending: true }),
    admin.from('money_targets').select('*').order('created_at', { ascending: true }),
    admin.from('prospects').select('*').order('score', { ascending: false }).order('name', { ascending: true }),
    admin.from('approvals').select('*').order('created_at', { ascending: false }).limit(200),
    admin.from('work_submissions').select('*').order('created_at', { ascending: false }).limit(200),
    admin.from('agent_memory').select('*').is('deleted_at', null).order('updated_at', { ascending: false }).limit(1000),
    admin.from('agents').select('*').order('created_at', { ascending: true }),
    admin.from('activity_events').select('*').order('created_at', { ascending: false }).limit(80),
    buildPushInfo(admin),
  ]);

  const results = [
    ['tasks', tasksRes],
    ['plans', plansRes],
    ['plan_steps', stepsRes],
    ['goals', goalsRes],
    ['milestones', milestonesRes],
    ['money_targets', moneyRes],
    ['prospects', prospectsRes],
    ['approvals', approvalsRes],
    ['work_submissions', submissionsRes],
    ['agent_memory', memoryRes],
    ['agents', agentsRes],
    ['activity_events', activityRes],
  ] as const;
  for (const [name, res] of results) assertOk(res, `bootstrap ${name}`);

  const stepsByPlan = new Map<string, PlanStep[]>();
  for (const row of (stepsRes.data ?? []) as any[]) {
    const step = mapPlanStep(row);
    const list = stepsByPlan.get(step.plan_id) ?? [];
    list.push(step);
    stepsByPlan.set(step.plan_id, list);
  }

  const milestonesByGoal = new Map<string, Milestone[]>();
  for (const row of (milestonesRes.data ?? []) as any[]) {
    const milestone = mapMilestone(row);
    const list = milestonesByGoal.get(milestone.goal_id) ?? [];
    list.push(milestone);
    milestonesByGoal.set(milestone.goal_id, list);
  }

  const ist = istNow(now);

  return {
    me: owner,
    today: ist.date,
    now: now.toISOString(),
    tasks: ((tasksRes.data ?? []) as any[]).map(mapTask) satisfies Task[],
    plans: ((plansRes.data ?? []) as any[]).map((row) => mapPlan(row, stepsByPlan.get(String(row.id)) ?? [])) satisfies Plan[],
    goals: ((goalsRes.data ?? []) as any[]).map((row) => mapGoal(row, milestonesByGoal.get(String(row.id)) ?? [])) satisfies Goal[],
    money: ((moneyRes.data ?? []) as any[]).map(mapMoneyTarget) satisfies MoneyTarget[],
    prospects: ((prospectsRes.data ?? []) as any[]).map(mapProspect) satisfies Prospect[],
    approvals: ((approvalsRes.data ?? []) as any[]).map(mapApproval) satisfies Approval[],
    submissions: ((submissionsRes.data ?? []) as any[]).map(mapSubmission) satisfies WorkSubmission[],
    memory: ((memoryRes.data ?? []) as any[]).map(mapMemoryEntry) satisfies MemoryEntry[],
    agents: ((agentsRes.data ?? []) as any[]).map((row) => mapAgent(row, now)) satisfies Agent[],
    activity: ((activityRes.data ?? []) as any[]).map(mapActivity) satisfies ActivityEvent[],
    push,
  };
}
