import AdminFormSection from "@/components/admin/AdminFormSection";
import AdminMediaUploadField from "@/components/admin/AdminMediaUploadField";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSaveBar from "@/components/admin/AdminSaveBar";
import { archiveBiographySectionAction, saveBiographySectionAction } from "@/app/admin/actions";
import { QueryNotice } from "@/app/admin/shared";
import { requireAdminProfile } from "@/lib/auth";
import { getApprovedMediaOptions, getBiographyAdminData } from "@/lib/admin-data";

export default async function AdminBiographyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminProfile(["owner", "administrator", "content_editor"]);
  const [sections, mediaOptions, query] = await Promise.all([getBiographyAdminData(), getApprovedMediaOptions({ kind: "image" }), searchParams]);

  return (
    <section className="adminPage">
      <AdminPageHeader
        eyebrow="Biography"
        title="Biography editor"
        description="Draft, reorder, publish and archive the narrative sections shown on the public biography page."
      />
      <QueryNotice searchParams={query} />

      <div className="adminRecordStack">
        <form action={saveBiographySectionAction} className="form">
          <AdminFormSection title="Create a new section" description="Add a new biography block with a slug, summary and publication state.">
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
              <label>
                Publication state
                <select name="publication_state" defaultValue="draft">
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
            </div>
            <label>
              Summary
              <textarea name="summary" rows={2} />
            </label>
            <label>
              Body
              <textarea name="body" rows={6} required />
            </label>
            <AdminMediaUploadField
              label="Biography image"
              inputName="linked_media_id"
              sessionInputName="linked_media_id_session_token"
              purpose="biography-image"
              mode="image-only"
              options={mediaOptions}
            />
          </AdminFormSection>
          <AdminSaveBar label="Create biography section" />
        </form>

        {sections.map((section: any) => (
          <article key={section.id} className="adminRecordCard">
            <form action={saveBiographySectionAction} className="form">
              <input type="hidden" name="id" value={section.id} />
              <AdminFormSection title={section.title} description={`Slug: ${section.slug}`}>
                <div className="formGrid">
                  <label>
                    Title
                    <input name="title" defaultValue={section.title} required />
                  </label>
                  <label>
                    Slug
                    <input name="slug" defaultValue={section.slug} required />
                  </label>
                  <label>
                    Display order
                    <input name="display_order" type="number" defaultValue={String(section.display_order ?? section.displayOrder ?? 0)} />
                  </label>
                  <label>
                    Publication state
                    <select name="publication_state" defaultValue={section.publication_state || "published"}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </label>
                </div>
                <label>
                  Summary
                  <textarea name="summary" rows={2} defaultValue={section.summary || ""} />
                </label>
                <label>
                  Body
                  <textarea name="body" rows={7} defaultValue={section.body} required />
                </label>
                <AdminMediaUploadField
                  label="Biography image"
                  inputName="linked_media_id"
                  sessionInputName="linked_media_id_session_token"
                  purpose="biography-image"
                  mode="image-only"
                  options={mediaOptions}
                  currentValue={section.linked_media_id || ""}
                />
              </AdminFormSection>
              <div className="adminActionRow">
                <AdminSaveBar label="Save biography section" />
              </div>
            </form>
            <form action={archiveBiographySectionAction} className="adminInlineForm">
              <input type="hidden" name="id" value={section.id} />
              <button className="button ghost darkButton" type="submit">
                Archive section
              </button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
