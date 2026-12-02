#ifndef MINDCORE_CAMERA_PTZ_NATIVE_H
#define MINDCORE_CAMERA_PTZ_NATIVE_H

#include <stddef.h>
#include <stdint.h>

typedef struct MindCoreUVCController MindCoreUVCController;

int mindcore_uvc_parse_camera_terminal_descriptor(
    const uint8_t *descriptor,
    size_t descriptor_length,
    uint8_t *terminal_id_out,
    uint32_t *controls_out
);

int mindcore_uvc_open(
    uint32_t location_id,
    uint16_t vendor_id,
    uint16_t product_id,
    MindCoreUVCController **controller_out,
    uint32_t *controls_out,
    char **error_out
);

int mindcore_uvc_control(
    MindCoreUVCController *controller,
    uint8_t selector,
    uint8_t request,
    void *data,
    uint16_t length,
    char **error_out
);

void mindcore_uvc_close(MindCoreUVCController *controller);

#endif
