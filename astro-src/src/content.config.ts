import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(''),
    author: z.string().min(1).optional(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    draft: z.boolean().optional(),
    // Higher numbers stay above other pinned posts. Omit or use 0 to leave a post in date order.
    pin: z.number().int().min(0).max(99).optional().default(0),
    tags: z.array(z.string().min(1)).min(1, '至少填写一个标签'),
  }),
})

const photos = defineCollection({
  loader: glob({ base: './src/content/photos', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      description: z.string().default(''),
      // 拍摄时间，精确到分钟即可。
      takenAt: z.coerce.date(),
      photo: image(),
      draft: z.boolean().optional(),
    }),
})

const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number().optional(),
    draft: z.boolean().optional(),
  }),
})

export const collections = { blog, photos, pages }
