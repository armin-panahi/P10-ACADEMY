import type { Site, Art } from '../src/site-types'
export declare const artNames: Art[]
export declare const quizSlugs: string[]
export declare function siteProblem(value: unknown): string
export declare function validSite(value: unknown): value is Site
export declare function publicSite(value: Site): Site
export declare function defaultSite(): Site
