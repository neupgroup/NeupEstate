For things like defining variables.
like fonts, colors, design, appid, etc.
use the following context.

tsconfig.json
-> "@base/*" means "./@base/*" use this
-> assets will also be in here.
-> app logos will be in here.


for things that are not specific to just this applications.
we use, our neup standard.

tsconfig.json
-> "@neup/*" meaning "./@neup/*"
for storing things like:

@neup/components -> @neup/components, universal ui components like buttons, toasts.
@neup/components/ui -> @neup/components/ui, for universal uis.
@neup/components/elements -> @neup/components/elements, for universal elements like toasts.
@neup/components/ -> @neup/components/

@neup/core -> @neup/core, for functions and helpers.
@neup/logica -> @neup/logica, for the neup system sdk.
@neup/auth -> @neup/auth, for the shared authentication implementation.



for files that are only specific to android or ios use:
"@android/*" -> "./android/*"
"@ios/*" -> respective folder for ios specific code generated.

## Listing representative roles

When displaying listing representatives in the Expo app, a listing can have
at most one `listingOwner` and one `listingParty`. It can have multiple
`listingSubParty` representatives and multiple `propertyOwner` representatives.
Normalize API responses to these cardinalities before rendering: keep the first
representative for each single-person role and retain every representative for
the multi-person roles.
