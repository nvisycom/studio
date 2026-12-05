<script setup lang="ts">
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "#console/components/ui/avatar";
import { getInitials, gradientForName } from "#console/utils/naming";
import { cn } from "#console/utils/shadcn";

// Attributes from the caller (a class, a title) land on the avatar itself, not
// the link or box around it.
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

interface Props {
	href?: string;
	size?: "xs" | "sm" | "md" | "lg";
	name?: string;
	src?: string;
	alt?: string;
}

const props = withDefaults(defineProps<Props>(), {
	size: "md",
});

const sizeClasses = computed(() => {
	switch (props.size) {
		case "xs":
			return "size-5 text-[9px]";
		case "sm":
			return "size-6 text-xs";
		case "lg":
			return "size-12 text-lg";
		default:
			return "size-8 text-sm";
	}
});

const initials = computed(() => {
	return props.name ? getInitials(props.name) : "";
});

const gradientStyle = computed(() => {
	const pair = gradientForName(props.name);
	return {
		background: `linear-gradient(135deg, ${pair.from} 0%, ${pair.to} 100%)`,
	};
});
</script>

<template>
  <component :is="href ? 'NuxtLink' : 'div'" :to="href" class="inline-block">
    <Avatar
      v-bind="attrs"
      :class="cn('rounded-full', sizeClasses, attrs.class as string)"
    >
      <AvatarImage v-if="src" :src="src" :alt="alt || name || 'Avatar'" />
      <AvatarFallback
        class="rounded-[inherit] text-white font-medium"
        :style="gradientStyle"
      >
        {{ initials }}
      </AvatarFallback>
    </Avatar>
  </component>
</template>
