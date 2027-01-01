import { supabase } from "@/lib/supabase/browser-client"

export const MESSAGE_IMAGE_LIMIT = 6000000

export const uploadMessageImage = async (path: string, image: File) => {
  const bucket = "message_images"

  if (image.size > MESSAGE_IMAGE_LIMIT) {
    throw new Error(`Maximum image size: ${MESSAGE_IMAGE_LIMIT / 1000000}MB`)
  }

  const { error } = await supabase.storage.from(bucket).upload(path, image, {
    upsert: true
  })

  if (error) {
    throw new Error("Error uploading image")
  }

  return path
}

export const getMessageImageFromStorage = async (filePath: string) => {
  const { data, error } = await supabase.storage
    .from("message_images")
    .createSignedUrl(filePath, 60 * 60 * 24) // 24hrs

  if (error) {
    throw new Error("Error downloading message image")
  }

  return data.signedUrl
}
