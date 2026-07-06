"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createServerActionSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase";
import { requireAdminProfile, requestAdminMagicLink, signInAdminWithPassword, signOutAdmin } from "@/lib/auth";
import { canManageAdminUsers, canManageContent, canManageFinance, canManageModeration } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { publishMediaRecord, unpublishMediaRecord } from "@/lib/media-publication";
import { finaliseUploadSession, getUploadSessionForAdmin } from "@/lib/upload-sessions";

function revalidateAdminAndPublic(...tags: string[]) {
  const merged = new Set(["public-content", ...tags]);
  merged.forEach((tag) => revalidateTag(tag, "max"));
}

async function insertAudit(profile: Awaited<ReturnType<typeof requireAdminProfile>>, action: string, entityType: string, entityId: string, summary: string, previousValue?: unknown, newValue?: unknown) {
  if (!isSupabaseConfigured()) return;
  const service = await createServerActionSupabaseClient();
  await service.from("audit_log").insert({
    actor_user_id: profile.userId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    summary,
    previous_value: previousValue ?? null,
    new_value: newValue ?? null,
  });
}

function requireCheckedConfirmation(formData: FormData) {
  return formData.get("confirmed") === "yes";
}

async function prepareAdminMediaSelection(input: {
  profile: Awaited<ReturnType<typeof requireAdminProfile>>;
  service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>;
  mediaId: string | null;
  sessionToken: string | null;
  purpose:
    | "biography-image"
    | "timeline-image"
    | "coordinator-image"
    | "programme-document"
    | "livestream-poster"
    | "gallery-cover";
  role: string;
  entityType: string;
  entityId: string;
  allowedTypes: Array<"image" | "video" | "document">;
}) {
  if (!input.mediaId) {
    return { media: null as any, sessionId: null as string | null };
  }
  const { data: media } = await input.service.from("media_items").select("*").eq("id", input.mediaId).maybeSingle();
  if (!media) {
    throw new Error("Selected media could not be found.");
  }
  if (!input.allowedTypes.includes(media.media_type)) {
    throw new Error("Selected media type is not allowed here.");
  }
  let sessionId: string | null = null;
  if (input.sessionToken) {
    const session = await getUploadSessionForAdmin({
      token: input.sessionToken,
      userId: input.profile.userId,
      purpose: input.purpose,
    });
    if (!session || media.upload_session_id !== session.id) {
      throw new Error("The uploaded media does not belong to this admin upload session.");
    }
    sessionId = session.id;
  } else if (media.moderation_status !== "approved") {
    throw new Error("Only approved existing media can be selected without a fresh upload session.");
  }

  await input.service
    .from("media_items")
    .update({
      associated_entity_type: input.entityType,
      associated_entity_id: input.entityId,
      media_role: input.role,
    })
    .eq("id", input.mediaId);

  return { media, sessionId };
}

function getMediaPublicValue(media: any) {
  return media?.display_url || media?.thumbnail_url || media?.public_url || media?.poster_url || null;
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function assertGalleryCollectionAssignable(
  service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>,
  input: { scope: "album" | "category"; slug: string | null },
) {
  if (!input.slug) {
    return;
  }
  const table = input.scope === "album" ? "gallery_albums" : "gallery_categories";
  const { data } = await service.from(table).select("slug, is_active, archived_at").eq("slug", input.slug).maybeSingle();
  if (!data) {
    throw new Error(`The selected ${input.scope} could not be found.`);
  }
  if (data.archived_at || data.is_active === false) {
    throw new Error(`The selected ${input.scope} must be restored before new media can be assigned.`);
  }
}

async function getNextScopedPosition(service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>, scope: "album" | "category" | "featured", slug?: string | null) {
  let query = service.from("media_items").select(scope === "album" ? "album_position" : scope === "category" ? "category_position" : "featured_position");
  if (scope === "album") query = query.eq("gallery_album_slug", slug || "");
  if (scope === "category") query = query.eq("gallery_category_slug", slug || "");
  if (scope === "featured") query = query.eq("featured", true);
  const { data } = await query;
  const key = scope === "album" ? "album_position" : scope === "category" ? "category_position" : "featured_position";
  const max = Math.max(0, ...(data || []).map((item: any) => Number(item[key] || 0)));
  return max + 1;
}

async function syncGalleryCollectionMetadata(
  service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>,
  input: { albumSlug?: string | null; categorySlug?: string | null; mediaIds: string[] },
) {
  if (input.albumSlug !== undefined) {
    const albumSlug = input.albumSlug || null;
    let albumTitle: string | null = null;
    if (albumSlug) {
      const { data: album } = await service.from("gallery_albums").select("title").eq("slug", albumSlug).maybeSingle();
      albumTitle = album?.title || null;
    }
    await service.from("media_items").update({ gallery_album_slug: albumSlug, gallery_album_title: albumTitle }).in("id", input.mediaIds);
  }
  if (input.categorySlug !== undefined) {
    const categorySlug = input.categorySlug || null;
    let categoryTitle: string | null = null;
    if (categorySlug) {
      const { data: category } = await service.from("gallery_categories").select("title").eq("slug", categorySlug).maybeSingle();
      categoryTitle = category?.title || null;
    }
    await service
      .from("media_items")
      .update({ gallery_category_slug: categorySlug, gallery_category_title: categoryTitle, media_category: categoryTitle })
      .in("id", input.mediaIds);
  }
}

async function assignSequentialPositions(
  service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>,
  input: { mediaIds: string[]; scope: "album" | "category"; slug: string | null },
) {
  if (!input.slug || !input.mediaIds.length) {
    const column = input.scope === "album" ? "album_position" : "category_position";
    await service.from("media_items").update({ [column]: 0 }).in("id", input.mediaIds);
    return;
  }
  await assertGalleryCollectionAssignable(service, input);
  let nextPosition = await getNextScopedPosition(service, input.scope, input.slug);
  const column = input.scope === "album" ? "album_position" : "category_position";
  for (const mediaId of input.mediaIds) {
    await service.from("media_items").update({ [column]: nextPosition }).eq("id", mediaId);
    nextPosition += 1;
  }
}

async function reorderMediaScope(
  service: Awaited<ReturnType<typeof createServerActionSupabaseClient>>,
  input: { mediaId: string; scope: "album" | "category" | "featured"; direction: "up" | "down" },
) {
  const orderColumn = input.scope === "album" ? "album_position" : input.scope === "category" ? "category_position" : "featured_position";
  const scopeColumn = input.scope === "album" ? "gallery_album_slug" : input.scope === "category" ? "gallery_category_slug" : null;
  const { data: current } = await service
    .from("media_items")
    .select(`id, ${orderColumn}, gallery_album_slug, gallery_category_slug, featured`)
    .eq("id", input.mediaId)
    .maybeSingle();
  if (!current) return;
  if (input.scope === "featured" && !current.featured) return;
  const scopeValue = scopeColumn ? current[scopeColumn] : true;
  if (scopeColumn && !scopeValue) return;
  let query = service.from("media_items").select(`id, ${orderColumn}`).order(orderColumn, { ascending: true });
  if (scopeColumn === "gallery_album_slug") query = query.eq("gallery_album_slug", String(scopeValue));
  if (scopeColumn === "gallery_category_slug") query = query.eq("gallery_category_slug", String(scopeValue));
  if (input.scope === "featured") query = query.eq("featured", true);
  const { data: rows } = await query;
  const ordered = (rows || []) as Array<{ id: string } & Record<string, number>>;
  const index = ordered.findIndex((item) => item.id === input.mediaId);
  if (index < 0) return;
  const swapIndex = input.direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= ordered.length) return;
  const reordered = [...ordered];
  const [item] = reordered.splice(index, 1);
  reordered.splice(swapIndex, 0, item);
  await Promise.all(
    reordered.map((entry, idx) =>
      service
        .from("media_items")
        .update({ [orderColumn]: idx + 1 })
        .eq("id", entry.id),
    ),
  );
}

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") || "");
  const password = String(formData.get("password") || "");
  const next = String(formData.get("next") || "/admin");
  if (!isSupabaseConfigured()) {
    const result = await signInAdminWithPassword(email, password);
    if (result.error) {
      redirect(`/admin/login?error=${encodeURIComponent(result.error)}&next=${encodeURIComponent(next)}`);
    }
    redirect(next);
  }

  const result = await requestAdminMagicLink(email, next);
  if (result.error) {
    redirect(`/admin/login?error=${encodeURIComponent(result.error)}&next=${encodeURIComponent(next)}`);
  }

  redirect(`/admin/login?sent=1&email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`);
}

export async function logoutAction() {
  await signOutAdmin();
  redirect("/admin/login");
}

export async function updateSiteSettingsAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const service = await createServerActionSupabaseClient();
  const id = String(formData.get("id"));
  const payload = {
    memorial_name: String(formData.get("memorial_name") || ""),
    subtitle: String(formData.get("subtitle") || ""),
    birth_date: String(formData.get("birth_date") || ""),
    passing_date: String(formData.get("passing_date") || ""),
    memorial_weekend: String(formData.get("memorial_weekend") || ""),
    hero_heading: String(formData.get("hero_heading") || ""),
    hero_message: String(formData.get("hero_message") || ""),
    homepage_biography_excerpt: String(formData.get("homepage_biography_excerpt") || ""),
    biography_introduction: String(formData.get("biography_introduction") || ""),
    seo_title: String(formData.get("seo_title") || ""),
    seo_description: String(formData.get("seo_description") || ""),
    whatsapp_share_text: String(formData.get("whatsapp_share_text") || ""),
    public_website_url: String(formData.get("public_website_url") || ""),
    default_timezone: String(formData.get("default_timezone") || "Africa/Douala"),
    open_graph_image: String(formData.get("open_graph_image") || ""),
    donation_instructions: String(formData.get("donation_instructions") || ""),
    livestream_fallback_message: String(formData.get("livestream_fallback_message") || ""),
    footer_message: String(formData.get("footer_message") || ""),
    family_whatsapp_contact: String(formData.get("family_whatsapp_contact") || ""),
    public_family_contacts: {
      primaryEmail: String(formData.get("family_contact_email") || ""),
      primaryPhone: String(formData.get("family_contact_phone") || ""),
    },
    mobile_money_settings: {
      visible: formData.get("mobile_money_visible") === "on",
      mtnDisplayName: String(formData.get("mtn_display_name") || ""),
      mtnDisplayNumber: String(formData.get("mtn_display_number") || ""),
      orangeDisplayName: "",
      orangeDisplayNumber: "",
    },
    venue_information: {
      overview: String(formData.get("venue_overview") || ""),
    },
    updated_at: new Date().toISOString(),
  };
  await service.from("site_settings").update(payload).eq("id", id);
  await insertAudit(profile, "settings.updated", "site_settings", id, "Memorial settings updated", null, payload);
  revalidateAdminAndPublic("site-settings");
  redirect("/admin/settings?saved=1");
}

export async function saveBiographySectionAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const service = await createServerActionSupabaseClient();
  const id = String(formData.get("id") || "");
  const linkedMediaId = String(formData.get("linked_media_id") || "") || null;
  const linkedMediaSessionToken = String(formData.get("linked_media_id_session_token") || "") || null;
  const payload = {
    title: String(formData.get("title") || ""),
    slug: String(formData.get("slug") || ""),
    summary: String(formData.get("summary") || ""),
    body: String(formData.get("body") || ""),
    body_format: "markdown",
    display_order: Number(formData.get("display_order") || 0),
    publication_state: String(formData.get("publication_state") || "draft"),
    linked_media_id: linkedMediaId,
  };
  if (id) {
    await service.from("biography_sections").update(payload).eq("id", id);
    if (linkedMediaId) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: linkedMediaId,
        sessionToken: linkedMediaSessionToken,
        purpose: "biography-image",
        role: "biography",
        entityType: "biography_section",
        entityId: id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "biography.updated", "biography_section", id, `Biography section ${payload.title} updated`, null, payload);
  } else {
    const { data } = await service.from("biography_sections").insert(payload).select("id").single();
    if (linkedMediaId && data?.id) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: linkedMediaId,
        sessionToken: linkedMediaSessionToken,
        purpose: "biography-image",
        role: "biography",
        entityType: "biography_section",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "biography.created", "biography_section", data?.id || payload.slug, `Biography section ${payload.title} created`, null, payload);
  }
  revalidateAdminAndPublic("biography");
  redirect("/admin/biography?saved=1");
}

export async function archiveBiographySectionAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const service = await createServerActionSupabaseClient();
  await service.from("biography_sections").update({ publication_state: "archived" }).eq("id", id);
  await insertAudit(profile, "biography.archived", "biography_section", id, "Biography section archived");
  revalidateAdminAndPublic("biography");
  redirect("/admin/biography?saved=1");
}

export async function saveTimelineEntryAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const mediaItemId = String(formData.get("media_item_id") || "") || null;
  const mediaSessionToken = String(formData.get("media_item_id_session_token") || "") || null;
  const payload = {
    date_label: String(formData.get("date_label") || ""),
    year: Number(formData.get("year") || 0) || null,
    title: String(formData.get("title") || ""),
    description: String(formData.get("description") || ""),
    image_reference: null as string | null,
    media_item_id: mediaItemId,
    display_order: Number(formData.get("display_order") || 0),
    publication_state: String(formData.get("publication_state") || "draft"),
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    const selection = mediaItemId
      ? await prepareAdminMediaSelection({
          profile,
          service,
          mediaId: mediaItemId,
          sessionToken: mediaSessionToken,
          purpose: "timeline-image",
          role: "timeline",
          entityType: "timeline_entry",
          entityId: id,
          allowedTypes: ["image"],
        })
      : { media: null, sessionId: null };
    await service.from("timeline_entries").update({ ...payload, image_reference: getMediaPublicValue(selection.media) }).eq("id", id);
    if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    await insertAudit(profile, "timeline.updated", "timeline_entry", id, `Timeline entry ${payload.title} updated`, null, payload);
  } else {
    const { data } = await service.from("timeline_entries").insert(payload).select("id").single();
    if (data?.id && mediaItemId) {
      const selection = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: mediaItemId,
        sessionToken: mediaSessionToken,
        purpose: "timeline-image",
        role: "timeline",
        entityType: "timeline_entry",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      await service.from("timeline_entries").update({ image_reference: getMediaPublicValue(selection.media) }).eq("id", data.id);
      if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    }
    await insertAudit(profile, "timeline.created", "timeline_entry", data?.id || payload.title, `Timeline entry ${payload.title} created`, null, payload);
  }
  revalidateAdminAndPublic("timeline");
  redirect("/admin/timeline?saved=1");
}

export async function moderateTributeAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageModeration(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const action = String(formData.get("action"));
  if (["reject", "archive"].includes(action) && !String(formData.get("reason") || "").trim()) {
    redirect(`/admin/tributes/${id}?error=reason-required`);
  }
  if (action === "archive" && !requireCheckedConfirmation(formData)) {
    redirect(`/admin/tributes/${id}?error=confirmation-required`);
  }
  const service = await createServerActionSupabaseClient();
  const patch =
    action === "approve"
      ? {
          moderation_status: "approved",
          published_at: new Date().toISOString(),
          rejection_reason: null,
          featured: formData.get("featured") === "on",
          slug: String(formData.get("slug") || `tribute-${id.slice(0, 8)}`),
        }
        : action === "reject"
        ? { moderation_status: "rejected", rejection_reason: String(formData.get("reason") || "Rejected by administrator.") }
        : action === "restore"
          ? { moderation_status: "pending", archived_at: null }
          : { moderation_status: "archived", archived_at: new Date().toISOString(), rejection_reason: String(formData.get("reason") || "Archived by administrator.") };
  await service.from("tributes").update(patch).eq("id", id);
  if (action === "approve") {
    await service
      .from("tribute_media")
      .update({ status: "approved", approved_at: new Date().toISOString() })
      .eq("tribute_id", id)
      .eq("status", "pending");
    const { data: tributeMediaItems } = await service
      .from("media_items")
      .select("id, storage_driver, private_path, media_type, mime_type, extension")
      .eq("tribute_id", id)
      .in("moderation_status", ["pending", "approved"]);
    for (const item of tributeMediaItems || []) {
      const published = await publishMediaRecord(item as any);
      await service
        .from("media_items")
        .update({
          moderation_status: "approved",
          published_at: new Date().toISOString(),
          processing_status: published ? "published" : "pending",
          public_path: published?.publicPath || null,
          public_url: published?.publicUrl || null,
          thumbnail_path: published?.thumbnailPath || null,
          thumbnail_url: published?.thumbnailUrl || null,
          display_path: published?.displayPath || null,
          display_url: published?.displayUrl || null,
          poster_path: published?.posterPath || null,
          poster_url: published?.posterUrl || null,
        })
        .eq("id", item.id);
    }
  } else if (action === "archive" || action === "reject") {
    const { data: tributeMediaItems } = await service
      .from("media_items")
      .select("id, storage_driver, private_path, media_type, mime_type, extension, public_path, thumbnail_path, display_path, poster_path")
      .eq("tribute_id", id);
    for (const item of tributeMediaItems || []) {
      await unpublishMediaRecord(item as any);
      await service
        .from("media_items")
        .update({
          moderation_status: action === "archive" ? "archived" : "rejected",
          archived_at: action === "archive" ? new Date().toISOString() : null,
          public_path: null,
          public_url: null,
          thumbnail_path: null,
          thumbnail_url: null,
          display_path: null,
          display_url: null,
          poster_path: null,
          poster_url: null,
        })
        .eq("id", item.id);
    }
  }
  await insertAudit(profile, `tribute.${action}`, "tribute", id, `Tribute ${action}d`);
  revalidateAdminAndPublic("tributes", "gallery");
  redirect(`/admin/tributes/${id}?saved=1`);
}

export async function updateTributeDetailsAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageModeration(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const payload = {
    contributor_name: String(formData.get("contributor_name") || ""),
    relationship: String(formData.get("relationship") || ""),
    relationship_category: String(formData.get("relationship_category") || ""),
    location: String(formData.get("location") || ""),
    tribute_message: String(formData.get("tribute_message") || ""),
    private_email: String(formData.get("private_email") || ""),
    private_phone: String(formData.get("private_phone") || ""),
    featured: formData.get("featured") === "on",
  };
  const service = await createServerActionSupabaseClient();
  await service.from("tributes").update(payload).eq("id", id);
  await insertAudit(profile, "tribute.updated", "tribute", id, "Tribute details updated");
  revalidateAdminAndPublic("tributes");
  redirect(`/admin/tributes/${id}?saved=1`);
}

export async function reviewTributeRevisionAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageModeration(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const revisionId = String(formData.get("revision_id") || "");
  const tributeId = String(formData.get("tribute_id") || "");
  const action = String(formData.get("action") || "reject");
  const service = await createServerActionSupabaseClient();

  const { data: revision } = await service.from("tribute_revisions").select("*").eq("id", revisionId).maybeSingle();
  if (!revision) {
    redirect(`/admin/tributes/${tributeId}?error=revision-missing`);
  }

  if (action === "approve") {
    const { data: currentTributeMedia } = await service
      .from("media_items")
      .select("id, storage_driver, private_path, media_type, mime_type, extension, public_path, thumbnail_path, display_path, poster_path")
      .eq("tribute_id", tributeId);

    await service
      .from("tributes")
      .update({
        contributor_name: revision.proposed_name,
        relationship: revision.proposed_relationship,
        location: revision.proposed_location,
        tribute_message: revision.proposed_message,
        profile_media_id: revision.replacement_profile_media_id || undefined,
        profile_image_position: revision.proposed_profile_image_position || undefined,
        edit_version: revision.version_number || 1,
      })
      .eq("id", tributeId);

    const removedIds = Array.isArray(revision.removed_media_ids) ? revision.removed_media_ids : [];
    for (const item of currentTributeMedia || []) {
      if (!removedIds.includes(item.id)) {
        continue;
      }
      await unpublishMediaRecord(item as any);
      await service
        .from("media_items")
        .update({
          moderation_status: "archived",
          archived_at: new Date().toISOString(),
          public_path: null,
          public_url: null,
          thumbnail_path: null,
          thumbnail_url: null,
          display_path: null,
          display_url: null,
          poster_path: null,
          poster_url: null,
        })
        .eq("id", item.id);
    }

    const { data: revisionMedia } = await service
      .from("media_items")
      .select("id, storage_driver, private_path, media_type, mime_type, extension")
      .eq("associated_entity_type", "tribute_revision")
      .eq("associated_entity_id", revisionId);

    for (const item of revisionMedia || []) {
      const published = await publishMediaRecord(item as any);
      await service
        .from("media_items")
        .update({
          tribute_id: tributeId,
          associated_entity_type: "tribute",
          associated_entity_id: tributeId,
          moderation_status: "approved",
          published_at: new Date().toISOString(),
          processing_status: published ? "published" : "pending",
          public_path: published?.publicPath || null,
          public_url: published?.publicUrl || null,
          thumbnail_path: published?.thumbnailPath || null,
          thumbnail_url: published?.thumbnailUrl || null,
          display_path: published?.displayPath || null,
          display_url: published?.displayUrl || null,
          poster_path: published?.posterPath || null,
          poster_url: published?.posterUrl || null,
        })
        .eq("id", item.id);
    }

    if (revision.replacement_profile_media_id) {
      const { data: replacementProfile } = await service
        .from("media_items")
        .select("id, storage_driver, private_path, media_type, mime_type, extension")
        .eq("id", revision.replacement_profile_media_id)
        .maybeSingle();
      if (replacementProfile) {
        const published = await publishMediaRecord(replacementProfile as any);
        await service
          .from("media_items")
          .update({
            tribute_id: tributeId,
            associated_entity_type: "tribute",
            associated_entity_id: tributeId,
            media_role: "profile",
            moderation_status: "approved",
            published_at: new Date().toISOString(),
            processing_status: published ? "published" : "pending",
            public_path: published?.publicPath || null,
            public_url: published?.publicUrl || null,
            thumbnail_path: published?.thumbnailPath || null,
            thumbnail_url: published?.thumbnailUrl || null,
            display_path: published?.displayPath || null,
            display_url: published?.displayUrl || null,
          })
          .eq("id", replacementProfile.id);
      }
    }
  }

  await service
    .from("tribute_revisions")
    .update({
      status: action === "approve" ? "approved" : "rejected",
      reviewed_at: new Date().toISOString(),
      reviewed_by: profile.userId,
    })
    .eq("id", revisionId);

  await insertAudit(
    profile,
    action === "approve" ? "tribute.revision.approved" : "tribute.revision.rejected",
    "tribute_revision",
    revisionId,
    action === "approve" ? "Contributor tribute revision approved" : "Contributor tribute revision rejected",
  );
  revalidateAdminAndPublic("tributes");
  redirect(`/admin/tributes/${tributeId}?saved=1`);
}

export async function updateMediaRecordAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if ((!canManageModeration(profile) && !canManageContent(profile)) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const service = await createServerActionSupabaseClient();
  const { data: existing } = await service
    .from("media_items")
    .select("id, storage_driver, private_path, media_type, mime_type, extension, public_path, thumbnail_path, display_path, poster_path, gallery_album_slug, gallery_category_slug, featured")
    .eq("id", id)
    .maybeSingle();
  const nextAlbumSlug = normalizeSlug(String(formData.get("gallery_album_slug") || ""));
  const nextCategorySlug = normalizeSlug(String(formData.get("gallery_category_slug") || ""));
  await assertGalleryCollectionAssignable(service, { scope: "album", slug: nextAlbumSlug || null });
  await assertGalleryCollectionAssignable(service, { scope: "category", slug: nextCategorySlug || null });
  const payload = {
    title: String(formData.get("title") || ""),
    caption: String(formData.get("caption") || ""),
    alt_text: String(formData.get("alt_text") || ""),
    gallery_album_slug: nextAlbumSlug || null,
    gallery_category_slug: nextCategorySlug || null,
    featured: formData.get("featured") === "on",
    poster_storage_path: String(formData.get("poster_storage_path") || "") || null,
    moderation_status: String(formData.get("moderation_status") || "pending"),
    thumbnail_pending: formData.get("thumbnail_pending") === "on",
  };
  let publicationPatch: Record<string, unknown> = {};
  if (existing && payload.moderation_status === "approved") {
    const published = await publishMediaRecord(existing);
    if (published) {
      publicationPatch = {
        public_path: published.publicPath,
        public_url: published.publicUrl,
        thumbnail_path: published.thumbnailPath || null,
        thumbnail_url: published.thumbnailUrl || null,
        display_path: published.displayPath || null,
        display_url: published.displayUrl || null,
        poster_path: published.posterPath || null,
        poster_url: published.posterUrl || null,
        processing_status: "published",
        publication_error: null,
        published_at: new Date().toISOString(),
      };
    }
  }
  if (existing && payload.moderation_status !== "approved") {
    await unpublishMediaRecord(existing);
    publicationPatch = {
      public_path: null,
      public_url: null,
      thumbnail_path: null,
      thumbnail_url: null,
      display_path: null,
      display_url: null,
      poster_path: null,
      poster_url: null,
      processing_status: "pending",
    };
  }
  const positionPatch: Record<string, number> = {};
  if (payload.gallery_album_slug && existing?.gallery_album_slug !== payload.gallery_album_slug) {
    positionPatch.album_position = await getNextScopedPosition(service, "album", payload.gallery_album_slug);
  } else if (!payload.gallery_album_slug) {
    positionPatch.album_position = 0;
  }
  if (payload.gallery_category_slug && existing?.gallery_category_slug !== payload.gallery_category_slug) {
    positionPatch.category_position = await getNextScopedPosition(service, "category", payload.gallery_category_slug);
  } else if (!payload.gallery_category_slug) {
    positionPatch.category_position = 0;
  }
  if (payload.featured && !existing?.featured) {
    positionPatch.featured_position = await getNextScopedPosition(service, "featured");
  } else if (!payload.featured) {
    positionPatch.featured_position = 0;
  }
  await service.from("media_items").update({ ...payload, ...publicationPatch, ...positionPatch }).eq("id", id);
  await syncGalleryCollectionMetadata(service, {
    albumSlug: payload.gallery_album_slug,
    categorySlug: payload.gallery_category_slug,
    mediaIds: [id],
  });
  await insertAudit(profile, "media.updated", "media_item", id, "Media metadata updated");
  revalidateAdminAndPublic("gallery", "tributes");
  redirect("/admin/media?saved=1");
}

export async function bulkUpdateMediaAssignmentsAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if ((!canManageModeration(profile) && !canManageContent(profile)) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const mediaIds = formData
    .getAll("media_ids")
    .map((item) => String(item || ""))
    .filter(Boolean);
  if (!mediaIds.length) redirect("/admin/media?error=selection-required");
  const action = String(formData.get("bulk_action") || "");
  const albumSlug = normalizeSlug(String(formData.get("target_album_slug") || ""));
  const categorySlug = normalizeSlug(String(formData.get("target_category_slug") || ""));
  const service = await createServerActionSupabaseClient();

  if (action === "assign-album") {
    await assertGalleryCollectionAssignable(service, { scope: "album", slug: albumSlug || null });
    await service.from("media_items").update({ gallery_album_slug: albumSlug || null }).in("id", mediaIds);
    await assignSequentialPositions(service, { mediaIds, scope: "album", slug: albumSlug || null });
    await syncGalleryCollectionMetadata(service, { albumSlug: albumSlug || null, mediaIds });
  } else if (action === "assign-category") {
    await assertGalleryCollectionAssignable(service, { scope: "category", slug: categorySlug || null });
    await service.from("media_items").update({ gallery_category_slug: categorySlug || null }).in("id", mediaIds);
    await assignSequentialPositions(service, { mediaIds, scope: "category", slug: categorySlug || null });
    await syncGalleryCollectionMetadata(service, { categorySlug: categorySlug || null, mediaIds });
  } else if (action === "mark-unassigned") {
    await service
      .from("media_items")
      .update({
        gallery_album_slug: null,
        gallery_album_title: null,
        gallery_category_slug: null,
        gallery_category_title: null,
        media_category: null,
        album_position: 0,
        category_position: 0,
      })
      .in("id", mediaIds);
  } else if (action === "archive") {
    await service.from("media_items").update({ moderation_status: "archived", archived_at: new Date().toISOString() }).in("id", mediaIds);
  } else if (action === "approve") {
    await service.from("media_items").update({ moderation_status: "approved", archived_at: null }).in("id", mediaIds);
  }

  await insertAudit(profile, "media.bulk-updated", "media_item", mediaIds.join(","), `Bulk media action: ${action}`);
  revalidateAdminAndPublic("gallery", "tributes");
  redirect("/admin/media?saved=1");
}

export async function moveMediaOrderAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if ((!canManageModeration(profile) && !canManageContent(profile)) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const mediaId = String(formData.get("id") || "");
  const scope = String(formData.get("scope") || "album") as "album" | "category" | "featured";
  const direction = String(formData.get("direction") || "up") as "up" | "down";
  const service = await createServerActionSupabaseClient();
  await reorderMediaScope(service, { mediaId, scope, direction });
  await insertAudit(profile, "media.reordered", "media_item", mediaId, `Media moved ${direction} within ${scope}`);
  revalidateAdminAndPublic("gallery");
  redirect("/admin/media?saved=1");
}

export async function archiveMediaAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageModeration(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const service = await createServerActionSupabaseClient();
  const action = String(formData.get("action") || "archive");
  const { data: existing } = await service
    .from("media_items")
    .select("id, storage_driver, private_path, media_type, mime_type, extension, public_path, thumbnail_path, display_path, poster_path")
    .eq("id", id)
    .maybeSingle();
  if (existing && action !== "restore") {
    await unpublishMediaRecord(existing);
  }
  const patch =
    action === "restore"
      ? { moderation_status: "pending", archived_at: null }
      : {
          moderation_status: "archived",
          archived_at: new Date().toISOString(),
          public_path: null,
          public_url: null,
          thumbnail_path: null,
          thumbnail_url: null,
          display_path: null,
          display_url: null,
          poster_path: null,
          poster_url: null,
        };
  await service.from("media_items").update(patch).eq("id", id);
  await insertAudit(profile, `media.${action}`, "media_item", id, `Media ${action}d`);
  revalidateAdminAndPublic("gallery", "tributes");
  redirect("/admin/media?saved=1");
}

export async function saveGalleryAlbumAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const coverMediaId = String(formData.get("cover_media_id") || "") || null;
  const coverSessionToken = String(formData.get("cover_media_id_session_token") || "") || null;
  const archived = formData.get("archived") === "on";
  const payload = {
    title: String(formData.get("title") || ""),
    slug: normalizeSlug(String(formData.get("slug") || "")),
    description: String(formData.get("description") || ""),
    category: String(formData.get("category") || ""),
    cover_media_id: coverMediaId,
    display_order: Number(formData.get("display_order") || 0),
    is_published: formData.get("is_published") === "on",
    is_active: formData.get("is_active") !== "off",
    archived_at: archived ? new Date().toISOString() : null,
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    await service.from("gallery_albums").update(payload).eq("id", id);
    if (coverMediaId) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: coverMediaId,
        sessionToken: coverSessionToken,
        purpose: "gallery-cover",
        role: "cover",
        entityType: "gallery_album",
        entityId: id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "gallery.updated", "gallery_album", id, "Gallery album updated");
  } else {
    const { data } = await service.from("gallery_albums").insert(payload).select("id").single();
    if (data?.id && coverMediaId) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: coverMediaId,
        sessionToken: coverSessionToken,
        purpose: "gallery-cover",
        role: "cover",
        entityType: "gallery_album",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "gallery.created", "gallery_album", data?.id || payload.slug, "Gallery album created");
  }
  revalidateAdminAndPublic("gallery");
  redirect("/admin/gallery?saved=1");
}

export async function saveGalleryCategoryAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const coverMediaId = String(formData.get("cover_media_id") || "") || null;
  const coverSessionToken = String(formData.get("cover_media_id_session_token") || "") || null;
  const archived = formData.get("archived") === "on";
  const payload = {
    title: String(formData.get("title") || ""),
    slug: normalizeSlug(String(formData.get("slug") || "")),
    description: String(formData.get("description") || ""),
    cover_media_id: coverMediaId,
    display_order: Number(formData.get("display_order") || 0),
    is_published: formData.get("is_published") === "on",
    is_active: formData.get("is_active") !== "off",
    archived_at: archived ? new Date().toISOString() : null,
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    await service.from("gallery_categories").update(payload).eq("id", id);
    if (coverMediaId) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: coverMediaId,
        sessionToken: coverSessionToken,
        purpose: "gallery-cover",
        role: "cover",
        entityType: "gallery_category",
        entityId: id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "gallery-category.updated", "gallery_category", id, "Gallery category updated");
  } else {
    const { data } = await service.from("gallery_categories").insert(payload).select("id").single();
    if (data?.id && coverMediaId) {
      const { sessionId } = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: coverMediaId,
        sessionToken: coverSessionToken,
        purpose: "gallery-cover",
        role: "cover",
        entityType: "gallery_category",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      if (sessionId) await finaliseUploadSession(sessionId);
    }
    await insertAudit(profile, "gallery-category.created", "gallery_category", data?.id || payload.slug, "Gallery category created");
  }
  revalidateAdminAndPublic("gallery");
  redirect("/admin/gallery?saved=1");
}

export async function saveProgrammeEventAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const pdfMediaId = String(formData.get("pdf_media_id") || "") || null;
  const pdfSessionToken = String(formData.get("pdf_media_id_session_token") || "") || null;
  const payload = {
    title: String(formData.get("title") || ""),
    slug: String(formData.get("slug") || ""),
    event_type: String(formData.get("event_type") || "Other"),
    description: String(formData.get("description") || ""),
    start_time: String(formData.get("start_time") || ""),
    end_time: String(formData.get("end_time") || ""),
    timezone: String(formData.get("timezone") || "Africa/Douala"),
    venue: String(formData.get("venue") || ""),
    address: String(formData.get("address") || ""),
    map_url: String(formData.get("map_url") || ""),
    publication_state: String(formData.get("publication_state") || "draft"),
    pdf_media_id: pdfMediaId,
    pdf_url: null as string | null,
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    const selection = pdfMediaId
      ? await prepareAdminMediaSelection({
          profile,
          service,
          mediaId: pdfMediaId,
          sessionToken: pdfSessionToken,
          purpose: "programme-document",
          role: "document",
          entityType: "programme_event",
          entityId: id,
          allowedTypes: ["document"],
        })
      : { media: null, sessionId: null };
    await service.from("programme_events").update({ ...payload, pdf_url: selection.media?.public_url || null }).eq("id", id);
    if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    await insertAudit(profile, "programme.updated", "programme_event", id, "Programme event updated");
  } else {
    const { data } = await service.from("programme_events").insert(payload).select("id").single();
    if (data?.id && pdfMediaId) {
      const selection = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: pdfMediaId,
        sessionToken: pdfSessionToken,
        purpose: "programme-document",
        role: "document",
        entityType: "programme_event",
        entityId: data.id,
        allowedTypes: ["document"],
      });
      await service.from("programme_events").update({ pdf_url: selection.media?.public_url || null }).eq("id", data.id);
      if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    }
    await insertAudit(profile, "programme.created", "programme_event", data?.id || payload.slug, "Programme event created");
  }
  revalidateAdminAndPublic("programme", "livestreams");
  redirect("/admin/programme?saved=1");
}

export async function saveProgrammeItemAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const eventId = String(formData.get("programme_event_id"));
  const payload = {
    programme_event_id: eventId,
    time_label: String(formData.get("time_label") || ""),
    title: String(formData.get("title") || ""),
    description: String(formData.get("description") || ""),
    participant_name: String(formData.get("participant_name") || ""),
    display_order: Number(formData.get("display_order") || 0),
    label: String(formData.get("title") || ""),
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    await service.from("programme_items").update(payload).eq("id", id);
  } else {
    await service.from("programme_items").insert(payload);
  }
  await insertAudit(profile, "programme.item.saved", "programme_event", eventId, "Programme item saved");
  revalidateAdminAndPublic("programme");
  redirect(`/admin/programme/${eventId}?saved=1`);
}

export async function saveLivestreamAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const posterMediaId = String(formData.get("poster_media_id") || "") || null;
  const posterSessionToken = String(formData.get("poster_media_id_session_token") || "") || null;
  const payload = {
    title: String(formData.get("title") || ""),
    slug: String(formData.get("slug") || ""),
    event_slug: String(formData.get("event_slug") || "") || null,
    platform: String(formData.get("platform") || "YouTube"),
    embed_url: String(formData.get("embed_url") || ""),
    external_url: String(formData.get("external_url") || ""),
    backup_url: String(formData.get("backup_url") || ""),
    scheduled_start: String(formData.get("scheduled_start") || ""),
    actual_start: String(formData.get("actual_start") || "") || null,
    end_time: String(formData.get("end_time") || "") || null,
    status: String(formData.get("status") || "scheduled"),
    manual_status_override: String(formData.get("manual_status_override") || "") || null,
    recording_url: String(formData.get("recording_url") || "") || null,
    backup_message: String(formData.get("backup_message") || ""),
    publication_state: String(formData.get("publication_state") || "draft"),
    poster_media_id: posterMediaId,
    poster_url: null as string | null,
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    const selection = posterMediaId
      ? await prepareAdminMediaSelection({
          profile,
          service,
          mediaId: posterMediaId,
          sessionToken: posterSessionToken,
          purpose: "livestream-poster",
          role: "poster",
          entityType: "livestream",
          entityId: id,
          allowedTypes: ["image"],
        })
      : { media: null, sessionId: null };
    await service.from("livestreams").update({ ...payload, poster_url: getMediaPublicValue(selection.media) }).eq("id", id);
    if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
  } else {
    const { data } = await service.from("livestreams").insert(payload).select("id").single();
    if (data?.id && posterMediaId) {
      const selection = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: posterMediaId,
        sessionToken: posterSessionToken,
        purpose: "livestream-poster",
        role: "poster",
        entityType: "livestream",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      await service.from("livestreams").update({ poster_url: getMediaPublicValue(selection.media) }).eq("id", data.id);
      if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    }
  }
  await insertAudit(profile, "livestream.saved", "livestream", id || payload.slug, "Livestream saved");
  revalidateAdminAndPublic("livestreams", "programme");
  redirect("/admin/livestreams?saved=1");
}

export async function saveCoordinatorAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const photoMediaId = String(formData.get("photo_media_id") || "") || null;
  const photoSessionToken = String(formData.get("photo_media_id_session_token") || "") || null;
  const payload = {
    department: String(formData.get("department") || ""),
    department_slug: String(formData.get("department_slug") || ""),
    department_description: String(formData.get("department_description") || ""),
    department_order: Number(formData.get("department_order") || 0),
    name: String(formData.get("name") || ""),
    role_title: String(formData.get("role_title") || ""),
    photo_url: null as string | null,
    photo_media_id: photoMediaId,
    private_phone: String(formData.get("private_phone") || "") || null,
    private_email: String(formData.get("private_email") || "") || null,
    public_phone: String(formData.get("public_phone") || "") || null,
    public_email: String(formData.get("public_email") || "") || null,
    public_phone_flag: formData.get("public_phone_flag") === "on",
    public_email_flag: formData.get("public_email_flag") === "on",
    display_order: Number(formData.get("display_order") || 0),
    is_active: formData.get("is_active") !== "off",
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    const selection = photoMediaId
      ? await prepareAdminMediaSelection({
          profile,
          service,
          mediaId: photoMediaId,
          sessionToken: photoSessionToken,
          purpose: "coordinator-image",
          role: "coordinator",
          entityType: "coordinator",
          entityId: id,
          allowedTypes: ["image"],
        })
      : { media: null, sessionId: null };
    await service.from("coordinators").update({ ...payload, photo_url: getMediaPublicValue(selection.media) }).eq("id", id);
    if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
  } else {
    const { data } = await service.from("coordinators").insert(payload).select("id").single();
    if (data?.id && photoMediaId) {
      const selection = await prepareAdminMediaSelection({
        profile,
        service,
        mediaId: photoMediaId,
        sessionToken: photoSessionToken,
        purpose: "coordinator-image",
        role: "coordinator",
        entityType: "coordinator",
        entityId: data.id,
        allowedTypes: ["image"],
      });
      await service.from("coordinators").update({ photo_url: getMediaPublicValue(selection.media) }).eq("id", data.id);
      if (selection.sessionId) await finaliseUploadSession(selection.sessionId);
    }
  }
  await insertAudit(profile, "coordinator.saved", "coordinator", id || payload.department_slug, "Coordinator record saved");
  revalidateAdminAndPublic("coordinators");
  redirect("/admin/coordinators?saved=1");
}

export async function saveTeamDefinitionAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageContent(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id") || "");
  const payload = {
    name: String(formData.get("name") || ""),
    slug: String(formData.get("slug") || ""),
    description: String(formData.get("description") || ""),
    coordinator_name: String(formData.get("coordinator_name") || ""),
    capacity: Number(formData.get("capacity") || 0) || null,
    is_active: formData.get("is_active") !== "off",
    public_signup_available: formData.get("public_signup_available") === "on",
    display_order: Number(formData.get("display_order") || 0),
  };
  const service = await createServerActionSupabaseClient();
  if (id) {
    await service.from("team_definitions").update(payload).eq("id", id);
  } else {
    await service.from("team_definitions").insert(payload);
  }
  await insertAudit(profile, "team.saved", "team_definition", id || payload.slug, "Team definition saved");
  revalidateAdminAndPublic("teams");
  redirect("/admin/teams?saved=1");
}

export async function updateTeamRegistrationAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!(canManageContent(profile) || canManageModeration(profile)) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const payload = {
    status: String(formData.get("status") || "pending"),
    primary_team_slug: String(formData.get("primary_team_slug") || "") || null,
    private_admin_notes: String(formData.get("private_admin_notes") || "") || null,
    contacted_at: formData.get("mark_contacted") === "on" ? new Date().toISOString() : null,
    approved_at: formData.get("status") === "approved" ? new Date().toISOString() : null,
    completed_at: formData.get("status") === "completed" ? new Date().toISOString() : null,
  };
  const service = await createServerActionSupabaseClient();
  await service.from("team_registrations").update(payload).eq("id", id);
  await insertAudit(profile, "team_registration.updated", "team_registration", id, "Team registration updated");
  revalidateAdminAndPublic("team-registrations");
  redirect("/admin/team-registrations?saved=1");
}

export async function verifyDonationAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageFinance(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const payload = {
    verification_state: String(formData.get("verification_state") || "verified"),
    internal_status: String(formData.get("internal_status") || "completed"),
    collector: String(formData.get("collector") || "") || null,
    receipt_reference: String(formData.get("receipt_reference") || "") || null,
    finance_notes: String(formData.get("finance_notes") || "") || null,
    in_kind_delivery_state: String(formData.get("in_kind_delivery_state") || "") || null,
    updated_at: new Date().toISOString(),
  };
  const service = await createServerActionSupabaseClient();
  await service.from("donations").update(payload).eq("id", id);
  await insertAudit(profile, "donation.updated", "donation", id, "Donation verification updated");
  revalidateAdminAndPublic("donations");
  redirect(`/admin/donations/${id}?saved=1`);
}

export async function ownerDonationOverrideAction(formData: FormData) {
  const profile = await requireAdminProfile(["owner"]);
  if (!isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const reason = String(formData.get("reason") || "").trim();
  if (!reason) {
    redirect(`/admin/donations/${id}?error=reason-required`);
  }
  if (!requireCheckedConfirmation(formData)) {
    redirect(`/admin/donations/${id}?error=confirmation-required`);
  }
  const service = await createServerActionSupabaseClient();
  const { data: before } = await service
    .from("donations")
    .select("provider_payment_status, verification_state, internal_status")
    .eq("id", id)
    .maybeSingle();
  const payload = {
    provider_payment_status: String(formData.get("provider_payment_status") || "pending"),
    verification_state: String(formData.get("verification_state") || "unverified"),
    internal_status: String(formData.get("internal_status") || "pending"),
    manual_override_reason: reason,
    updated_at: new Date().toISOString(),
  };
  await service.from("donations").update(payload).eq("id", id);
  await insertAudit(
    profile,
    "donation.owner_override",
    "donation",
    id,
    "Owner manually overrode provider-facing donation state",
    before,
    payload,
  );
  revalidateAdminAndPublic("donations");
  redirect(`/admin/donations/${id}?saved=1`);
}

export async function inviteAdminUserAction(formData: FormData) {
  const profile = await requireAdminProfile(["owner", "administrator"]);
  if (!isSupabaseConfigured()) {
    redirect("/admin/users?error=supabase-not-configured");
  }
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const displayName = String(formData.get("display_name") || "").trim();
  const role = String(formData.get("role") || "moderator");
  if (!email.includes("@") || displayName.length < 2) {
    redirect("/admin/users?error=invalid-invitation");
  }
  if (role === "owner" && profile.role !== "owner") {
    redirect("/admin/users?error=owner-only");
  }

  const service = createServiceRoleSupabaseClient();
  await service.from("admin_users").upsert(
    {
      email,
      display_name: displayName,
      role,
      is_active: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "email" },
  );
  const { data: existingInvite } = await service
    .from("admin_invitations")
    .select("id")
    .eq("email", email)
    .in("invitation_state", ["pending", "sent"])
    .maybeSingle();
  if (existingInvite) {
    redirect("/admin/users?error=duplicate-invitation");
  }

  const { data: invitedUser, error: inviteError } = await service.auth.admin.inviteUserByEmail(email, {
    data: { display_name: displayName, requested_role: role },
  });
  const invitationState = inviteError ? "failed" : "sent";
  await service.from("admin_invitations").insert({
    email,
    display_name: displayName,
    role,
    invited_by_user_id: profile.userId,
    invited_user_id: invitedUser.user?.id || null,
    invitation_state: invitationState,
    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString(),
    sent_at: inviteError ? null : new Date().toISOString(),
    failure_reason: inviteError ? "Invitation delivery is unavailable in this environment." : null,
  });
  await insertAudit(profile, "admin_invitation.created", "admin_invitation", email, `Admin invitation created for ${email}`);
  redirect(`/admin/users?${inviteError ? "error=invite-delivery-unavailable" : "saved=1"}`);
}

export async function updateAdminInvitationAction(formData: FormData) {
  const profile = await requireAdminProfile(["owner", "administrator"]);
  if (!isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("id"));
  const action = String(formData.get("action"));
  const service = createServiceRoleSupabaseClient();
  if (action === "revoke") {
    await service
      .from("admin_invitations")
      .update({ invitation_state: "revoked", revoked_at: new Date().toISOString() })
      .eq("id", id);
  } else if (action === "resend") {
    const { data: invitation } = await service.from("admin_invitations").select("*").eq("id", id).maybeSingle();
    if (!invitation) redirect("/admin/users?error=invite-not-found");
    const { error } = await service.auth.admin.inviteUserByEmail(invitation.email, {
      data: { display_name: invitation.display_name, requested_role: invitation.role },
    });
    await service
      .from("admin_invitations")
      .update({
        invitation_state: error ? "failed" : "sent",
        sent_at: error ? invitation.sent_at : new Date().toISOString(),
        failure_reason: error ? "Invitation delivery is unavailable in this environment." : null,
      })
      .eq("id", id);
  }
  await insertAudit(profile, `admin_invitation.${action}`, "admin_invitation", id, `Admin invitation ${action}d`);
  redirect("/admin/users?saved=1");
}

export async function saveAdminUserAction(formData: FormData) {
  const profile = await requireAdminProfile();
  if (!canManageAdminUsers(profile) || !isSupabaseConfigured()) redirect("/admin?error=forbidden");
  const id = String(formData.get("admin_user_id"));
  const authUserId = String(formData.get("auth_user_id") || "") || null;
  const currentRole = String(formData.get("current_role") || "");
  const role = String(formData.get("role"));
  const isActive = formData.get("is_active") === "on";
  const displayName = String(formData.get("display_name") || "");
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const service = await createServerActionSupabaseClient();
  if (profile.role !== "owner" && (role === "owner" || currentRole === "owner")) {
    redirect("/admin/users?error=owner-only");
  }
  const { data: owners } = await service.from("admin_users").select("id, auth_user_id").eq("role", "owner").eq("is_active", true);
  if (authUserId === profile.userId && (!isActive || role !== profile.role)) {
    redirect("/admin/users?error=self-change");
  }
  if (owners && owners.length === 1 && owners[0].id === id && (!isActive || role !== "owner")) {
    redirect("/admin/users?error=last-owner");
  }
  await service
    .from("admin_users")
    .update({ display_name: displayName, role, is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (authUserId) {
    await service
      .from("admin_profiles")
      .upsert(
        {
          user_id: authUserId,
          display_name: displayName || email,
          role,
          is_active: isActive,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
  }

  await insertAudit(profile, "admin_user.updated", "admin_user", id, "Admin directory record updated");
  revalidateAdminAndPublic("users");
  redirect("/admin/users?saved=1");
}
