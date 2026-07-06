import AdminFilterBar from "@/components/admin/AdminFilterBar";
import { AdminBadge } from "@/components/admin/AdminBadge";
import AdminFormSection from "@/components/admin/AdminFormSection";
import AdminMediaPreview from "@/components/admin/AdminMediaPreview";
import AdminPagination from "@/components/admin/AdminPagination";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import {
  archiveMediaAction,
  bulkUpdateMediaAssignmentsAction,
  moveMediaOrderAction,
  updateMediaRecordAction,
} from "@/app/admin/actions";
import { QueryNotice, formatDateTime, readStringParam, StatusBadge } from "@/app/admin/shared";
import { getAdminMediaPreviewMap, getGalleryAdminData, getMediaAdminData } from "@/lib/admin-data";
import { requireAdminProfile } from "@/lib/auth";

function AssignmentBadge({ albumSlug, categorySlug }: { albumSlug?: string | null; categorySlug?: string | null }) {
  if (!albumSlug && !categorySlug) {
    return <AdminBadge tone="warning">Unassigned</AdminBadge>;
  }
  if (albumSlug && categorySlug) {
    return <AdminBadge tone="info">Album + category</AdminBadge>;
  }
  return <AdminBadge tone="neutral">{albumSlug ? "Album" : "Category"}</AdminBadge>;
}

export default async function AdminMediaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminProfile(["owner", "administrator", "content_editor", "moderator"]);
  const query = await searchParams;
  const status = readStringParam(query.status, "all");
  const kind = readStringParam(query.kind, "all");
  const assignment = readStringParam(query.assignment, "all");
  const album = readStringParam(query.album, "all");
  const category = readStringParam(query.category, "all");
  const sort = readStringParam(query.sort, "newest");
  const q = readStringParam(query.q);
  const page = Number(readStringParam(query.page, "1"));
  const pageSize = Number(readStringParam(query.pageSize, "20"));
  const items = await getMediaAdminData({ status, kind, q, assignment: assignment as any, album, category, sort: sort as any, page, pageSize });
  const [previewMap, galleryData] = await Promise.all([getAdminMediaPreviewMap(items.rows as any), getGalleryAdminData()]);

  return (
    <section className="adminPage">
      <AdminPageHeader
        eyebrow="Media library"
        title="Media review and assignment"
        description="Review uploads, keep unassigned items visible, and place approved media into albums or categories with a saved public order."
      />
      <QueryNotice searchParams={query} />

      <form className="form">
        <AdminFilterBar>
          <label>
            Status
            <select name="status" defaultValue={status}>
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label>
            Assignment
            <select name="assignment" defaultValue={assignment}>
              <option value="all">All assignments</option>
              <option value="unassigned">Unassigned</option>
              <option value="album">Assigned to album</option>
              <option value="category">Assigned to category</option>
            </select>
          </label>
          <label>
            Album
            <select name="album" defaultValue={album}>
              <option value="all">All albums</option>
              {galleryData.albums.map((entry: any) => (
                <option key={entry.slug} value={entry.slug}>
                  {entry.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select name="category" defaultValue={category}>
              <option value="all">All categories</option>
              {galleryData.categories.map((entry: any) => (
                <option key={entry.slug} value={entry.slug}>
                  {entry.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Media type
            <select name="kind" defaultValue={kind}>
              <option value="all">All types</option>
              <option value="image">Images</option>
              <option value="video">Video</option>
              <option value="document">Documents</option>
            </select>
          </label>
          <label>
            Sort
            <select name="sort" defaultValue={sort}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
          <label>
            Search contributor or title
            <input name="q" defaultValue={q} placeholder="Family archive, uploader..." />
          </label>
          <label>
            Page size
            <select name="pageSize" defaultValue={String(items.pageSize)}>
              <option value="20">20</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </label>
          <button className="button" type="submit">
            Filter media
          </button>
        </AdminFilterBar>
      </form>

      <form id="bulk-media-form" action={bulkUpdateMediaAssignmentsAction} className="form adminPanel">
        <div className="adminPanelHeader">
          <h2>Bulk actions</h2>
          <p>Select media below, then assign, unassign, approve, or archive in one step.</p>
        </div>
        <div className="formGrid">
          <label>
            Action
            <select name="bulk_action" defaultValue="assign-category">
              <option value="assign-category">Assign selected to category</option>
              <option value="assign-album">Assign selected to album</option>
              <option value="mark-unassigned">Mark selected unassigned</option>
              <option value="approve">Approve selected</option>
              <option value="archive">Archive selected</option>
            </select>
          </label>
          <label>
            Target category
            <select name="target_category_slug" defaultValue="">
              <option value="">No category</option>
              {galleryData.categories.map((entry: any) => (
                <option key={entry.slug} value={entry.slug}>
                  {entry.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target album
            <select name="target_album_slug" defaultValue="">
              <option value="">No album</option>
              {galleryData.albums.map((entry: any) => (
                <option key={entry.slug} value={entry.slug}>
                  {entry.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="button" type="submit">
          Apply to selected media
        </button>
      </form>

      <div className="adminRecordStack">
        {items.rows.map((item: any) => (
          <article key={item.id} className="form adminMediaEditorCard">
            <form action={updateMediaRecordAction}>
              <input type="hidden" name="id" value={item.id} />
              <div className="adminMediaEditorLayout">
                <div>
                  <label className="check">
                    <input form="bulk-media-form" type="checkbox" name="media_ids" value={item.id} />
                    Select for bulk actions
                  </label>
                  <AdminMediaPreview
                    kind={item.media_type || item.kind || "image"}
                    url={previewMap.get(item.id) || item.publicUrl || null}
                    alt={item.alt_text || item.altText || item.title || "Media preview"}
                  />
                </div>
                <div>
                  <div className="adminMetaRow">
                    <StatusBadge status={item.moderation_status || (item.approved ? "approved" : "pending")} />
                    <AssignmentBadge albumSlug={item.gallery_album_slug} categorySlug={item.gallery_category_slug} />
                    {item.featured ? <AdminBadge tone="info">featured</AdminBadge> : null}
                  </div>
                  <p className="subtle">Uploaded {formatDateTime(item.created_at || item.date)}</p>
                  <p className="subtle">
                    Album: {item.gallery_album_slug || "None"} • Category: {item.gallery_category_slug || "None"} • Order: album {item.album_position ?? 0},
                    category {item.category_position ?? 0}, featured {item.featured_position ?? 0}
                  </p>
                  <AdminFormSection title={item.title || item.file_name || "Media record"} description={item.contributor_name || item.contributor || "Uploaded item"}>
                    <div className="formGrid">
                      <label>
                        Title
                        <input name="title" defaultValue={item.title || ""} />
                      </label>
                      <label>
                        Album
                        <select name="gallery_album_slug" defaultValue={item.gallery_album_slug || ""}>
                          <option value="">Unassigned</option>
                          {galleryData.albums.map((entry: any) => (
                            <option key={entry.slug} value={entry.slug}>
                              {entry.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Category
                        <select name="gallery_category_slug" defaultValue={item.gallery_category_slug || ""}>
                          <option value="">Unassigned</option>
                          {galleryData.categories.map((entry: any) => (
                            <option key={entry.slug} value={entry.slug}>
                              {entry.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Moderation status
                        <select name="moderation_status" defaultValue={item.moderation_status || "pending"}>
                          <option value="pending">Pending</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                          <option value="archived">Archived</option>
                        </select>
                      </label>
                      <label>
                        Poster storage path
                        <input name="poster_storage_path" defaultValue={item.poster_storage_path || ""} />
                      </label>
                    </div>
                    <label>
                      Caption
                      <textarea name="caption" rows={3} defaultValue={item.caption || ""} />
                    </label>
                    <label>
                      Alt text
                      <textarea name="alt_text" rows={2} defaultValue={item.alt_text || item.altText || ""} />
                    </label>
                    <div className="adminCheckRow">
                      <label className="check">
                        <input name="featured" type="checkbox" defaultChecked={item.featured} />
                        Feature publicly
                      </label>
                      <label className="check">
                        <input name="thumbnail_pending" type="checkbox" defaultChecked={Boolean(item.thumbnail_pending)} />
                        Thumbnail still pending
                      </label>
                    </div>
                  </AdminFormSection>
                </div>
              </div>
              <div className="adminSaveBar">
                <p>Approved but unassigned media stays visible here and can still appear in the public All Media view once approved.</p>
                <div className="adminActionRow">
                  <button className="button" type="submit">
                    Save media record
                  </button>
                </div>
              </div>
            </form>
            <div className="adminActionRow">
              <form action={moveMediaOrderAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="scope" value="album" />
                <input type="hidden" name="direction" value="up" />
                <button className="button ghost" type="submit">
                  Album up
                </button>
              </form>
              <form action={moveMediaOrderAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="scope" value="album" />
                <input type="hidden" name="direction" value="down" />
                <button className="button ghost" type="submit">
                  Album down
                </button>
              </form>
              <form action={moveMediaOrderAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="scope" value="category" />
                <input type="hidden" name="direction" value="up" />
                <button className="button ghost" type="submit">
                  Category up
                </button>
              </form>
              <form action={moveMediaOrderAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="scope" value="category" />
                <input type="hidden" name="direction" value="down" />
                <button className="button ghost" type="submit">
                  Category down
                </button>
              </form>
              {item.featured ? (
                <>
                  <form action={moveMediaOrderAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="scope" value="featured" />
                    <input type="hidden" name="direction" value="up" />
                    <button className="button ghost" type="submit">
                      Featured up
                    </button>
                  </form>
                  <form action={moveMediaOrderAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="scope" value="featured" />
                    <input type="hidden" name="direction" value="down" />
                    <button className="button ghost" type="submit">
                      Featured down
                    </button>
                  </form>
                </>
              ) : null}
              <form action={archiveMediaAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="action" value={item.archived_at ? "restore" : "archive"} />
                <button className="button ghost darkButton" type="submit">
                  {item.archived_at ? "Restore media" : "Archive media"}
                </button>
              </form>
            </div>
          </article>
        ))}
      </div>
      <AdminPagination pathname="/admin/media" searchParams={query} pagination={items} />
    </section>
  );
}
