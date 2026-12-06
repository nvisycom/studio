<script setup lang="ts">
import { Separator } from "#console/components/ui/separator";
import { SidebarTrigger } from "#console/components/ui/sidebar";

// A page names its section with `pageCategory` (a `header.category.*` key) in
// definePageMeta, shown at the start of the header as plain text: the section's
// tabs, if any, are its navigation. A page that draws its own breadcrumb in the
// socket sets none.
const pageCategory = usePageCategory();
</script>

<template>
  <!-- One flex row: the sidebar trigger, then the page's section and whatever
       the page teleports into the socket, which take the rest and shrink to
       fit. -->
  <header
    class="sticky top-0 z-10 flex h-11 shrink-0 items-center gap-2 border-b border-border/50 bg-background/80 px-3 backdrop-blur-sm rounded-t-xl"
  >
    <div class="flex shrink-0 items-center gap-2">
      <SidebarTrigger class="-ml-1" />
      <Separator orientation="vertical" class="h-4 bg-border/50" />
    </div>

    <div class="flex min-w-0 flex-1 items-center gap-2">
      <span v-if="pageCategory" class="mr-2 shrink-0 text-sm text-foreground">
        {{ pageCategory }}
      </span>
      <!-- The socket: a page teleports its own header row here via HeaderSocket.
           `display: contents` so an empty socket takes no space; the teleported
           child carries its own `flex-1`. -->
      <div id="header-socket" class="contents" />
    </div>
  </header>
</template>
