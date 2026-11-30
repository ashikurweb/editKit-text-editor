<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class EditKitUploadController extends Controller
{
    public function __construct()
    {
        $this->middleware('auth');
    }

    public function upload(Request $request)
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'max:10240', 'mimes:jpg,jpeg,png,gif,webp,avif,pdf,doc,docx'],
        ]);

        $file = $validated['file'];
        $path = $file->store('editkit', 's3');

        return response()->json([
            'url' => Storage::disk('s3')->url($path),
            'name' => $file->getClientOriginalName(),
            'size' => $file->getSize(),
            'mimeType' => $file->getMimeType(),
        ]);
    }

    public function localUpload(Request $request)
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'max:10240', 'mimes:jpg,jpeg,png,gif,webp,avif,pdf,doc,docx'],
        ]);

        $file = $validated['file'];
        $path = $file->store('public/editkit');

        return response()->json([
            'url' => Storage::url($path),
            'name' => $file->getClientOriginalName(),
            'size' => $file->getSize(),
            'mimeType' => $file->getMimeType(),
        ]);
    }
}
