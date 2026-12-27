<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AccountResource;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\Encoders\JpegEncoder;
use Intervention\Image\ImageManager;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AvatarController extends Controller
{
    /** Upload or replace the signed-in user's profile photo. */
    public function store(Request $request): AccountResource
    {
        // 1. Validation: must be a real image, max 2 MB
        $request->validate([
            'photo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        // 2. Process: crop to a 256 x 256 square, save as JPEG, remove metadata (GPS)
        $image = (new ImageManager(new Driver))
            ->decodePath($request->file('photo')->getRealPath())
            ->cover(256, 256);
        $bytes = $image->encode(new JpegEncoder(quality: 85, strip: true))->toString();

        // 3. Store the file under a random name
        $user = $request->user();
        $path = Str::random(40).'.jpg';
        Storage::disk('avatars')->put($path, $bytes);

        // 4. Delete the old photo, if any, then save the new path in the database
        if ($user->avatar_path) {
            Storage::disk('avatars')->delete($user->avatar_path);
        }
        $user->update(['avatar_path' => $path]);

        return new AccountResource($user->fresh());
    }

    /** Send the signed-in user's photo. */
    public function show(Request $request): StreamedResponse
    {
        $path = $request->user()->avatar_path;
        abort_unless($path && Storage::disk('avatars')->exists($path), 404);

        return Storage::disk('avatars')->response($path);
    }

    /** Administrator: send any user's photo (route model binding gives the User from {user}). */
    public function showFor(User $user): StreamedResponse
    {
        abort_unless($user->avatar_path && Storage::disk('avatars')->exists($user->avatar_path), 404);

        return Storage::disk('avatars')->response($user->avatar_path);
    }

    /**
     * Any user's photo for the management office (Managers and Administrators), or your own.
     * Residents and Technicians cannot see other people's photos (403).
     */
    public function showUser(Request $request, User $user): StreamedResponse
    {
        $viewer = $request->user();
        abort_unless($viewer->isOffice() || $viewer->is($user), 403);
        abort_unless($user->avatar_path && Storage::disk('avatars')->exists($user->avatar_path), 404);

        return Storage::disk('avatars')->response($user->avatar_path);
    }

    /** Remove the photo and go back to initials. */
    public function destroy(Request $request): AccountResource
    {
        $user = $request->user();
        if ($user->avatar_path) {
            Storage::disk('avatars')->delete($user->avatar_path);
            $user->update(['avatar_path' => null]);
        }

        return new AccountResource($user->fresh());
    }
}