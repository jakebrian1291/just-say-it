import { createFileRoute } from "@tanstack/react-router";
import { HomeView } from "@/components/game/home-view";

export const Route = createFileRoute("/")({ component: HomeView });
