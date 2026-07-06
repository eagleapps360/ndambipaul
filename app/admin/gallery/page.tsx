import AdminFormSection from "@/components/admin/AdminFormSection";
import AdminMediaUploadField from "@/components/admin/AdminMediaUploadField";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSaveBar from "@/components/admin/AdminSaveBar";
import AdminTable from "@/components/admin/AdminTable";
import { saveGalleryAlbumAction, saveGalleryCategoryAction } from "@/app/admin/actions";
import { QueryNotice, StatusBadge } from "@/app/admin/shared";
import { getApprovedMediaOptions, getGalleryAdminData } from "@/lib/admin-data";
import { requireAdminProfile } from "@/lib/auth";

export default async function AdminGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminProfile(["owner", "administrator", "content_editor", "moderator"]);
  const [{ albums, categories, media }, imageOptions, query] = await Promise.all([
    getGalleryAdminData(),
    getApprovedMediaOptions({ kind: "image" }),
    searchParams,
  ]);

  return (
    <section className="adminPage">
      <AdminPageHeader
        eyebrow="Gallery structure"
        title="Albums, categories, and ordering"
        description="Use categories for broad classification, albums for curated groupings, and keep approved media ready for public ordering."
      />
      <QueryNotice searchParams={query} />

      <div className="adminSplitGrid">
        <form action={saveGalleryCategoryAction} className="form">
          <AdminFormSection title="Create category" description="Categories are broad public labels such as Family, Faith, or Community.">
            <div className="formGrid">
              <label>
                Title
                <input name="title" required />
              </label>
              <label>
                Slug
                <input name="slug" required />
              </label>
              <label>
                Display order
                <input name="display_order" type="number" defaultValue="0" />
              </label>
              <AdminMediaUploadField
                label="Category cover image"
                inputName="cover_media_id"
                sessionInputName="cover_media_id_session_token"
                purpose="gallery-cover"
                mode="image-only"
                options={imageOptions}
              />
            </div>
            <label>
              Description
              <textarea name="description" rows={4} />
            </label>
            <div className="adminCheckRow">
              <label className="check">
                <input name="is_published" type="checkbox" />
                Published publicly
              </label>
              <label className="check">
                <input name="is_active" type="checkbox" defaultChecked />
                Active category
              </label>
              <label className="check">
                <input name="archived" type="checkbox" />
                Archived
              </label>
            </div>
          </AdminFormSection>
          <AdminSaveBar label="Create category" />
        </form>

        <form action={saveGalleryAlbumAction} className="form">
          <AdminFormSection title="Create album" description="Albums are curated collections that can sit alongside category assignments.">
            <div className="formGrid">
              <label>
                Title
                <input name="title" required />
              </label>
              <label>
                Slug
                <input name="slug" required />
              </label>
              <label>
                Category label
                <input name="category" />
              </label>
              <label>
                Display order
                <input name="display_order" type="number" defaultValue="0" />
              </label>
              <AdminMediaUploadField
                label="Album cover image"
                inputName="cover_media_id"
                sessionInputName="cover_media_id_session_token"
                purpose="gallery-cover"
                mode="image-only"
                options={imageOptions}
              />
            </div>
            <label>
              Description
              <textarea name="description" rows={4} />
            </label>
            <div className="adminCheckRow">
              <label className="check">
                <input name="is_published" type="checkbox" />
                Published publicly
              </label>
              <label className="check">
                <input name="is_active" type="checkbox" defaultChecked />
                Active album
              </label>
              <label className="check">
                <input name="archived" type="checkbox" />
                Archived
              </label>
            </div>
          </AdminFormSection>
          <AdminSaveBar label="Create album" />
        </form>
      </div>

      <div className="adminSplitGrid">
        <article className="adminPanel">
          <div className="adminPanelHeader">
            <h2>Approved media inventory</h2>
            <p>Unassigned media stays valid and can be classified later from the media library.</p>
          </div>
          <AdminTable
            columns={["Title", "Album", "Category", "Status", "Featured"]}
            rows={media.map((item: any) => ({
              Title: item.title || item.id,
              Album: item.gallery_album_slug || "Unassigned",
              Category: item.gallery_category_slug || "Unassigned",
              Status: <StatusBadge status={item.moderation_status || "approved"} />,
              Featured: item.featured ? `Yes (#${item.featured_position || 0})` : "No",
            }))}
            emptyTitle="No approved media yet"
            emptyCopy="Approve files in the Media Library before assigning them to albums or categories."
          />
        </article>

        <article className="adminPanel">
          <div className="adminPanelHeader">
            <h2>Public structure summary</h2>
          </div>
          <AdminTable
            columns={["Type", "Title", "Slug", "Order", "State"]}
            rows={[
              ...categories.map((item: any) => ({
                Type: "Category",
                Title: item.title,
                Slug: item.slug,
                Order: String(item.display_order ?? 0),
                State: item.archived_at ? "Archived" : item.is_published ? "Published" : "Draft",
              })),
              ...albums.map((item: any) => ({
                Type: "Album",
                Title: item.title,
                Slug: item.slug,
                Order: String(item.display_order ?? 0),
                State: item.archived_at ? "Archived" : item.is_published ? "Published" : "Draft",
              })),
            ]}
            emptyTitle="No gallery structure yet"
            emptyCopy="Create a category or album to start organising the public gallery."
          />
        </article>
      </div>

      <div className="adminRecordStack">
        {categories.map((category: any) => (
          <form key={category.id} action={saveGalleryCategoryAction} className="form adminRecordCard">
            <input type="hidden" name="id" value={category.id} />
            <AdminFormSection title={category.title} description={`Category • ${category.slug}`}>
              <div className="formGrid">
                <label>
                  Title
                  <input name="title" defaultValue={category.title} required />
                </label>
                <label>
                  Slug
                  <input name="slug" defaultValue={category.slug} required />
                </label>
                <label>
                  Display order
                  <input name="display_order" type="number" defaultValue={String(category.display_order ?? 0)} />
                </label>
                <AdminMediaUploadField
                  label="Category cover image"
                  inputName="cover_media_id"
                  sessionInputName="cover_media_id_session_token"
                  purpose="gallery-cover"
                  mode="image-only"
                  options={imageOptions}
                  currentValue={category.cover_media_id || ""}
                />
              </div>
              <label>
                Description
                <textarea name="description" rows={4} defaultValue={category.description || ""} />
              </label>
              <div className="adminCheckRow">
                <label className="check">
                  <input name="is_published" type="checkbox" defaultChecked={Boolean(category.is_published)} />
                  Published publicly
                </label>
                <label className="check">
                  <input name="is_active" type="checkbox" defaultChecked={category.is_active !== false} />
                  Active category
                </label>
                <label className="check">
                  <input name="archived" type="checkbox" defaultChecked={Boolean(category.archived_at)} />
                  Archived
                </label>
              </div>
            </AdminFormSection>
            <AdminSaveBar label="Save category" />
          </form>
        ))}

        {albums.map((album: any) => (
          <form key={album.id} action={saveGalleryAlbumAction} className="form adminRecordCard">
            <input type="hidden" name="id" value={album.id} />
            <AdminFormSection title={album.title} description={`Album • ${album.slug}`}>
              <div className="formGrid">
                <label>
                  Title
                  <input name="title" defaultValue={album.title} required />
                </label>
                <label>
                  Slug
                  <input name="slug" defaultValue={album.slug} required />
                </label>
                <label>
                  Category label
                  <input name="category" defaultValue={album.category || ""} />
                </label>
                <label>
                  Display order
                  <input name="display_order" type="number" defaultValue={String(album.display_order ?? 0)} />
                </label>
                <AdminMediaUploadField
                  label="Album cover image"
                  inputName="cover_media_id"
                  sessionInputName="cover_media_id_session_token"
                  purpose="gallery-cover"
                  mode="image-only"
                  options={imageOptions}
                  currentValue={album.cover_media_id || ""}
                />
              </div>
              <label>
                Description
                <textarea name="description" rows={4} defaultValue={album.description || ""} />
              </label>
              <div className="adminCheckRow">
                <label className="check">
                  <input name="is_published" type="checkbox" defaultChecked={Boolean(album.is_published)} />
                  Published publicly
                </label>
                <label className="check">
                  <input name="is_active" type="checkbox" defaultChecked={album.is_active !== false} />
                  Active album
                </label>
                <label className="check">
                  <input name="archived" type="checkbox" defaultChecked={Boolean(album.archived_at)} />
                  Archived
                </label>
              </div>
            </AdminFormSection>
            <AdminSaveBar label="Save album" />
          </form>
        ))}
      </div>
    </section>
  );
}
