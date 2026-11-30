"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import {
  Award,
  BookOpen,
  Briefcase,
  CalendarDays,
  Compass,
  FolderOpen,
  GraduationCap,
  Layers,
  Presentation,
  Target,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  getPersonaConfig,
  type PersonaDefinition,
  type PersonaIconKey,
} from "@/config/personas";
import type {
  CurrentUserSummaryDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

export const PERSONA_ICON_MAP: Record<PersonaIconKey, LucideIcon> = {
  graduation: GraduationCap,
  book: BookOpen,
  briefcase: Briefcase,
  users: Users,
  calendar: CalendarDays,
  folder: FolderOpen,
  trophy: Trophy,
  compass: Compass,
  layers: Layers,
  presentation: Presentation,
  target: Target,
  award: Award,
};

export function PersonaIcon({
  name,
  className,
}: {
  name: PersonaIconKey;
  className?: string;
}) {
  const Icon = PERSONA_ICON_MAP[name] ?? GraduationCap;
  return <Icon className={className} />;
}

interface PersonaContextValue {
  persona: PersonaDefinition;
  activeWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  user: CurrentUserSummaryDTO;
  maxWorkspaces: number;
}

const PersonaContext = createContext<PersonaContextValue | null>(null);

export function PersonaProvider({
  activeWorkspace,
  workspaces,
  user,
  maxWorkspaces,
  children,
}: {
  activeWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  user: CurrentUserSummaryDTO;
  maxWorkspaces: number;
  children: ReactNode;
}) {
  const persona = getPersonaConfig(activeWorkspace.persona);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.persona = persona.id;
  }, [persona.id]);

  return (
    <PersonaContext.Provider
      value={{
        persona,
        activeWorkspace,
        workspaces,
        user,
        maxWorkspaces,
      }}
    >
      {children}
    </PersonaContext.Provider>
  );
}

export function usePersona(): PersonaDefinition {
  const ctx = useContext(PersonaContext);
  if (!ctx) {
    return getPersonaConfig("student");
  }
  return ctx.persona;
}

export function useWorkspaceContextClient(): PersonaContextValue | null {
  return useContext(PersonaContext);
}
