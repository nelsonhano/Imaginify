"use server";

import { v2 as cloudinary } from 'cloudinary';
import { revalidatePath } from "next/cache";
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';

import { connectToDatabase } from "../database/mongoose";
import Image from '../database/models/image.model';
import User from "../database/models/user.model";
import { handleError } from "../utils";

const populateUser = (query: any) => query.populate({
    path: 'creator',
    model: User,
    select: '_id firstName lastName clerkId'
})

//ADD IMAGE
export async function addImage({ image, userId, path}: AddImageParams) {
    try {
        await connectToDatabase();

        const { userId: clerkId } = await auth();
        if (!clerkId) throw new Error("Unauthorized");

        const currentUser = await User.findOne({ clerkId });
        if (!currentUser || currentUser._id.toString() !== userId) {
            throw new Error("Unauthorized");
        }

        const creator = await User.findById(userId);
        
        if (!creator) {
            throw new Error("User not Found");
        }
         
        const newImage = await Image.create({
            ...image,
            creator: creator._id,
        });
        console.log(newImage);
        
        revalidatePath(path)
        
        return JSON.parse(JSON.stringify(newImage));
    } catch (error) {
        handleError(error)
    }
}

//UPDATE IMAGE
export async function updateImage({ image, userId, path }: UpdateImageParams) {
    try { 
        await connectToDatabase();

        const { userId: clerkId } = await auth();
        if (!clerkId) throw new Error("Unauthorized");

        const currentUser = await User.findOne({ clerkId });
        if (!currentUser || currentUser._id.toString() !== userId) {
            throw new Error("Unauthorized");
        }

        const imageToUpdate = await Image.findById(image._id);

        if (!imageToUpdate || imageToUpdate.creator.toString() !== userId) {
            throw new Error("Unauthorized or Image Not Found");
        }

        const updatedImage = await Image.findByIdAndUpdate(
            imageToUpdate._id,
            image,
            {new: true}
        )

        revalidatePath(path)

        return JSON.parse(JSON.stringify(updatedImage ));
    } catch (error) {
        handleError(error)
    }
}


//DELETE IMAGE
export async function deleteImage(imageId: string) {
    try {
        await connectToDatabase();

        const { userId: clerkId } = await auth();
        if (!clerkId) throw new Error("Unauthorized");

        const currentUser = await User.findOne({ clerkId });
        if (!currentUser) throw new Error("User not found");

        const image = await Image.findById(imageId);
        if (!image) throw new Error("Image not found");

        if (image.creator.toString() !== currentUser._id.toString()) {
            throw new Error("Unauthorized");
        }

        await Image.findByIdAndDelete(imageId);
    } catch (error) {
        handleError(error);
    }
    redirect('/');
}
//GET IMAGE
export async function getImageById(imageId: string) {
    try {
        await connectToDatabase();

        const image = await populateUser(Image.findById(imageId));
        
        if (!image) return null;

        return JSON.parse(JSON.stringify(image));
    } catch (error) {
        console.error("Failed to get image by id:", error);
        return null;
    }
}

//GET IMAGES
export async function getAllImages({ limit = 9, page = 1, searchQuery = ''}: {
    limit?: number; page: number; searchQuery?: string;
}) {
    try {
        await connectToDatabase();

        let query: any = {};

        if (searchQuery) {
            try {
                cloudinary.config({
                    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
                    api_key: process.env.NEXT_CLOUDINARY_CLOUD_KEY,
                    api_secret: process.env.NEXT_CLOUDINARY_CLOUD_SECRETE,
                    secure: true,
                });

                const expression = `folder=imaginify AND ${searchQuery}`;
                const { resources } = await cloudinary.search
                    .expression(expression)
                    .execute();

                const resourcesIds = resources.map((resource: any) => resource.public_id);

                query = {
                    $or: [
                        { publicId: { $in: resourcesIds } },
                        { title: { $regex: searchQuery, $options: 'i' } }
                    ]
                };
            } catch (searchError) {
                console.error("Cloudinary search failed, falling back to database search:", searchError);
                query = {
                    title: { $regex: searchQuery, $options: 'i' }
                };
            }
        }

        const skipAmount = (Number(page) - 1) * limit;

        const images = await populateUser(Image.find(query))
            .sort({ updatedAt: -1 })
            .skip(skipAmount)
            .limit(limit);
            
        const totalImages = await Image.find(query).countDocuments();
        const savedImages = await Image.find().countDocuments();

        return {
            data: JSON.parse(JSON.stringify(images)),
            totalPage: Math.ceil(totalImages / limit),
            totalPages: Math.ceil(totalImages / limit),
            savedImages,
        };
    } catch (error) {
        console.error("Failed to load images from database:", error);
        return {
            data: [],
            totalPage: 1,
            totalPages: 1,
            savedImages: 0,
        };
    }
}

// GET IMAGES BY USER
export async function getUserImages({
    limit = 9,
    page = 1,
    userId,
}: {
    limit?: number;
    page: number;
    userId: string;
}) {
    try {
        await connectToDatabase();

        const skipAmount = (Number(page) - 1) * limit;

        const images = await populateUser(Image.find({ creator: userId }))
            .sort({ updatedAt: -1 })
            .skip(skipAmount)
            .limit(limit);

        const totalImages = await Image.find({ creator: userId }).countDocuments();

        return {
            data: JSON.parse(JSON.stringify(images)),
            totalPages: Math.ceil(totalImages / limit),
            totalPage: Math.ceil(totalImages / limit),
            totalImages,
        };
    } catch (error) {
        console.error("Failed to load user images from database:", error);
        return {
            data: [],
            totalPages: 1,
            totalPage: 1,
            totalImages: 0,
        };
    }
}